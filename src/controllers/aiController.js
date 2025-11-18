import axios from "axios";
import { callResponsesApi } from "../services/openaiService.js";
import { listAvailableMcpTools, runMcpTool } from "../services/mcpService.js";

const LOGGING_ENDPOINT = process.env.LOGGING_ENDPOINT;
const APP_ID = process.env.LOGGING_APP_ID;
const API_KEY = process.env.LOGGING_API_KEY;

const MAX_AGENT_STEPS = 3;
const MAX_MESSAGE_CHARS = 200_000; // ~200 KB
const MAX_TOOL_RESULT_CHARS = 100_000;
const MAX_CONVERSATION_MESSAGES = 12;

async function sendLog(payload) {
	if (!LOGGING_ENDPOINT || !APP_ID || !API_KEY) {
		console.warn("Configuración de logging Frida incompleta, log omitido");
		return;
	}

	try {
		await axios.post(LOGGING_ENDPOINT, payload, {
			headers: {
				"app-id": APP_ID,
				"x-api-key": API_KEY,
				"Content-Type": "application/json",
			},
		});
		console.log("Log enviado a Frida");
	} catch (error) {
		console.error("Error enviando log a Frida:", error.message);
	}
}

function buildAgentSystemPrompt() {
	const tools = listAvailableMcpTools()
		.map((tool) => `- ${tool.name}: ${tool.description || "Sin descripción"}`)
		.join("\n");

	return [
		"Eres un asistente que puede consultar herramientas MCP del backend.",
		"Dispones de las siguientes herramientas:",
		tools || "- (no hay herramientas registradas)",
		"",
		"Reglas:",
		'1. Si necesitas una herramienta responde SOLO con JSON: {"type":"tool_request","tool":"NOMBRE","arguments":{...}}',
		'2. Cuando tengas una respuesta final responde SOLO con JSON: {"type":"final_response","message":"..."}',
		"3. Responde en español y no incluyas texto fuera del JSON.",
		"4. Si no necesitas herramientas, responde directamente con final_response."
	].join("\n");
}

function truncateText(text, maxLength) {
	if (!text) {
		return "";
	}

	if (text.length <= maxLength) {
		return text;
	}

	return `${text.slice(0, maxLength)}\n[TRUNCADO: ${text.length - maxLength} caracteres omitidos]`;
}

function normalizeReplyText(value) {
	if (value == null) {
		return "";
	}

	if (typeof value === "string") {
		return value;
	}

	try {
		return JSON.stringify(value, null, 2);
	} catch {
		return String(value);
	}
}

function pushMessage(conversation, role, text) {
	const contentType = role === "assistant" ? "output_text" : "input_text";
	conversation.push({
		role,
		content: [{ type: contentType, text: truncateText(text, MAX_MESSAGE_CHARS) }]
	});
	enforceConversationWindow(conversation);
}

function enforceConversationWindow(conversation) {
	if (conversation.length <= MAX_CONVERSATION_MESSAGES) {
		return;
	}

	const systemIndex = conversation.findIndex((msg) => msg.role === "system");
	const systemMessage = systemIndex >= 0 ? conversation[systemIndex] : null;
	const withoutSystem = conversation.filter((_, idx) => idx !== systemIndex);
	const tail = withoutSystem.slice(-(MAX_CONVERSATION_MESSAGES - (systemMessage ? 1 : 0)));

	conversation.length = 0;
	if (systemMessage) {
		conversation.push(systemMessage);
	}
	conversation.push(...tail);
}

function formatToolResult(structured) {
	const serialized = JSON.stringify(structured);
	if (serialized.length <= MAX_TOOL_RESULT_CHARS) {
		return serialized;
	}

	if (Array.isArray(structured?.logs)) {
		const sampleSize = Math.max(1, Math.min(10, structured.logs.length));
		const sample = structured.logs.slice(0, sampleSize);
		return JSON.stringify({
			resumen: `Resultado truncado. Se muestran ${sampleSize} de ${structured.logs.length} registros.`,
			registros_total: structured.logs.length,
			muestra: sample
		});
	}

	return truncateText(serialized, MAX_TOOL_RESULT_CHARS);
}

function extractOutputText(response) {
	if (response?.output_text) {
		return response.output_text;
	}

	if (Array.isArray(response?.output)) {
		const combined = response.output
			.map((item) => {
				if (!Array.isArray(item?.content)) {
					return "";
				}

				return item.content
					.map((content) => content?.text || "")
					.filter(Boolean)
					.join("\n");
			})
			.filter(Boolean)
			.join("\n")
			.trim();

		return combined;
	}

	return "";
}

export async function chat(req, res) {
	const start = Date.now();
	const { message, email = "user@example.com", userID = "anon" } = req.body;

	if (!message) {
		return res.status(400).json({ error: "Falta el mensaje" });
	}

	try {
		const conversation = [];
		pushMessage(conversation, "system", buildAgentSystemPrompt());
		pushMessage(conversation, "user", message);

		const toolRuns = [];
		let reply = "";
		let lastResponse = null;

		for (let step = 0; step < MAX_AGENT_STEPS; step++) {
			const response = await callResponsesApi({ input: conversation });
			lastResponse = response;
			const rawOutput = extractOutputText(response)?.trim();

			if (!rawOutput) {
				reply = "No recibí respuesta del modelo.";
				break;
			}

			let parsed;
			try {
				parsed = JSON.parse(rawOutput);
			} catch {
				reply = rawOutput;
				break;
			}

			if (parsed?.type === "tool_request") {
				const toolName = parsed.tool;
				const args = parsed.arguments || {};

				try {
					const result = await runMcpTool(toolName, args);
					const structured = result?.structuredContent ?? result;
					const safeSerialized = formatToolResult(structured);

					toolRuns.push({
						tool: toolName,
						arguments: args,
						result: structured
					});

					pushMessage(conversation, "assistant", rawOutput);
					pushMessage(
						conversation,
						"user",
						`RESULTADO_TOOL(${toolName}): ${safeSerialized}`
					);
				} catch (toolError) {
					const errorMessage = `Error ejecutando la herramienta ${toolName}: ${toolError.message}`;
					toolRuns.push({
						tool: toolName,
						arguments: args,
						error: toolError.message
					});

					pushMessage(conversation, "assistant", rawOutput);
					pushMessage(conversation, "user", `ERROR_TOOL(${toolName}): ${errorMessage}`);
				}

				continue;
			}

			if (parsed?.type === "final_response") {
				reply = normalizeReplyText(parsed.message);
				break;
			}

			reply = rawOutput;
			break;
		}

		if (!reply) {
			reply = "No pude generar una respuesta en este momento.";
		}

		const latency = Date.now() - start;
		const completionTokens = lastResponse?.usage?.completion_tokens || 0;
		const promptTokens = lastResponse?.usage?.prompt_tokens || 0;
		const totalTokens = lastResponse?.usage?.total_tokens || completionTokens + promptTokens;

		const modelName = lastResponse?.model || process.env.OPENAI_MODEL || "gpt-4o-mini";

		const logPayload = {
			completion_tokens: completionTokens,
			createdAt: new Date().toISOString(),
			custom_metrics: { temperature: 0.2, tool_runs: toolRuns.length },
			email,
			from_cache: false,
			latency,
			model: modelName,
			prompt: message,
			prompt_tokens: promptTokens,
			response: reply,
			status: "success",
			total_tokens: totalTokens,
			tool_runs: toolRuns,
			userID,
		};

		sendLog(logPayload);

		return res.json({ reply, toolRuns });
	} catch (error) {
		const latency = Date.now() - start;
		console.error("Error en Azure OpenAI:", error.response?.data || error.message);
		const errMsg = error.response?.data || error.message || "Error desconocido";

		const errorPayload = {
			completion_tokens: 0,
			createdAt: new Date().toISOString(),
			custom_metrics: { temperature: 0.2 },
			email,
			from_cache: false,
			latency,
			model: process.env.OPENAI_MODEL || "gpt-4o-mini",
			prompt: message,
			prompt_tokens: 0,
			response: JSON.stringify(errMsg),
			status: "error",
			total_tokens: 0,
			userID,
		};

		sendLog(errorPayload);

		return res.status(500).json({
			error: "Error al procesar la solicitud de IA",
			details: errMsg,
		});
	}
}


