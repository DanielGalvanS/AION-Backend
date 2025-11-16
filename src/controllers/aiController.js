import axios from "axios";
import { callResponsesApi } from "../services/openaiService.js";

const LOGGING_ENDPOINT = process.env.LOGGING_ENDPOINT;
const APP_ID = process.env.LOGGING_APP_ID;
const API_KEY = process.env.LOGGING_API_KEY;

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

export async function chat(req, res) {
    const start = Date.now();
    const { message, email = "user@example.com", userID = "anon" } = req.body;

    if (!message) {
        return res.status(400).json({ error: "Falta el mensaje" });
    }

    try {
        const response = await callResponsesApi({ input: message });
        const latency = Date.now() - start;
        const completionTokens = response.usage?.completion_tokens || 0;
        const promptTokens = response.usage?.prompt_tokens || 0;
        const totalTokens = response.usage?.total_tokens || completionTokens + promptTokens;
        const reply = response.output_text || JSON.stringify(response.output);

        const modelName = response.model || process.env.OPENAI_MODEL || "gpt-4o-mini";

        const logPayload = {
            completion_tokens: completionTokens,
            createdAt: new Date().toISOString(),
            custom_metrics: { temperature: 0.7 },
            email,
            from_cache: false,
            latency,
            model: modelName,
            prompt: message,
            prompt_tokens: promptTokens,
            response: reply,
            status: "success",
            total_tokens: totalTokens,
            userID,
        };

        sendLog(logPayload);

        return res.json({ reply });
    } catch (error) {
        const latency = Date.now() - start;
        console.error("Error en Azure OpenAI:", error.response?.data || error.message);
        const errMsg = error.response?.data || error.message || "Error desconocido";

        const errorPayload = {
            completion_tokens: 0,
            createdAt: new Date().toISOString(),
            custom_metrics: { temperature: 0.7 },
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


