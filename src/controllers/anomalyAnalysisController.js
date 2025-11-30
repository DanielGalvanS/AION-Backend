import { Log } from "../models/index.js";
import { callResponsesApi } from "../services/openaiService.js";
import { sequelize } from "../config/database.js";

function extractTextFromResponse(resp) {
    try {
        if (resp.output && Array.isArray(resp.output)) {
            const parts = resp.output[0]?.content || [];
            const text = parts
                .map((p) => (typeof p === "string" ? p : p?.text || ""))
                .join("");
            if (text.trim()) return text;
        }

        if (resp.output_text) return resp.output_text;
        return JSON.stringify(resp);
    } catch (error) {
        return JSON.stringify(resp);
    }
}

function extractJson(text) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end === -1) return null;
    return text.substring(start, end + 1);
}

export async function analyzeOne(req, res) {
    try {
        const { logId } = req.body;
        if (!logId) {
            return res.status(400).json({ error: "Falta el ID del log" });
        }

        const log = await Log.findByPk(logId);
        if (!log) {
            return res.status(404).json({ error: "No se encontró la anomalía" });
        }

        const prompt = `
Eres un analista experto en observabilidad y DevOps.
Debes responder **EXCLUSIVAMENTE** con JSON válido. NO agregues texto fuera del JSON, ni markdown, ni comentarios.

Formato OBLIGATORIO:
{
  "problema_detectado": "Texto corto que describa el problema principal",
  "severidad": 0-100,
  "descripcion": "Explicación breve del problema y por qué ocurre",
  "soluciones": [
    {
      "titulo": "Título de la solución 1",
      "descripcion": "Detalles prácticos y técnicos de cómo resolverlo",
      "pasos": ["Paso 1...", "Paso 2...", "Paso 3..."],
      "tiempo_estimado": "Ej: 2-5 minutos",
      "efectividad": "Porcentaje aproximado, ej: 95%"
    },
    {
      "titulo": "Título de la solución 2",
      "descripcion": "Detalles prácticos y técnicos de cómo resolverlo",
      "pasos": ["Paso 1...", "Paso 2...", "Paso 3..."],
      "tiempo_estimado": "Ej: 2-5 minutos",
      "efectividad": "Porcentaje aproximado, ej: 90%"
    },
    {
      "titulo": "Título de la solución 3",
      "descripcion": "Detalles prácticos y técnicos de cómo resolverlo",
      "pasos": ["Paso 1...", "Paso 2...", "Paso 3..."],
      "tiempo_estimado": "Ej: 2-5 minutos",
      "efectividad": "Porcentaje aproximado, ej: 85%"
    }
  ]
}

Si no puedes analizar, responde ÚNICAMENTE:
{"error": "No se pudo analizar"}

Anomalía a analizar (log del sistema):
ID: ${log.id}
Métrica: ${log.metric_name}
Valor: ${log.value}
Evento: ${log.event_type}
Servidor: ${log.server_name}
Cliente: ${log.client_name}
Descripción: ${log.description || "Sin descripción"}
`;

        // Llamada a OpenAI / Modelo
        const response = await callResponsesApi({ input: prompt });
        const rawText = extractTextFromResponse(response);
        const jsonText = extractJson(rawText);

        if (!jsonText) {
            console.error("No se encontró JSON en la respuesta de IA:", rawText);
            return res
                .status(500)
                .json({ error: "La IA no devolvió JSON válido", raw: rawText });
        }

        let parsed;
        try {
            parsed = JSON.parse(jsonText);
        } catch (error) {
            console.error("Error al parsear JSON de IA:", jsonText);
            return res
                .status(500)
                .json({ error: "JSON inválido devuelto por la IA", json: jsonText });
        }

        // Guardar historial de analisis en analysis_history
        try {
            const userId = req.user?.id || req.auth?.user?.id || null;

            await sequelize.query(
                `
                INSERT INTO public.analysis_history
                    (user_id, analysis_type, parameters, result_summary, anomalies_detected, details)
                VALUES
                    (:userId, :analysisType, :parameters, :resultSummary, :anomaliesDetected, :details)
                `,
                {
                    replacements: {
                        userId,
                        analysisType: "single_log_ai_analysis",
                        parameters: JSON.stringify({ logId }),
                        resultSummary: parsed.problema_detectado || "AI analysis completed",
                        anomaliesDetected: parsed.severidad ?? null,
                        details: JSON.stringify(parsed),
                    },
                }
            );
        } catch (err) {
            console.error("Error saving analysis history:", err);
        }

        // Respuesta final al cliente
        return res.status(200).json(parsed);

    } catch (error) {
        console.error("Error en análisis IA:", error);
        return res.status(500).json({
            error: "Error interno en análisis",
            details: error.message,
        });
    }
}
