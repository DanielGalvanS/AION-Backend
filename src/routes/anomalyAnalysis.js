import express from "express";
import { Log } from "../models/index.js";
import OpenAI from "openai";
import "dotenv/config";

const router = express.Router();

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: process.env.OPENAI_BASE_URL, // https://tu-recurso.openai.azure.com/openai/v1/
});

// Helper: sacar texto del Responses API
function extractTextFromResponse(resp) {
  try {
    // Nuevo Responses API: resp.output[0].content[*].text
    if (resp.output && Array.isArray(resp.output)) {
      const parts = resp.output[0]?.content || [];
      const text = parts
        .map((p) => (typeof p === "string" ? p : p?.text || ""))
        .join("");
      if (text.trim()) return text;
    }
    // Fallback
    if (resp.output_text) return resp.output_text;
    return JSON.stringify(resp);
  } catch (e) {
    return JSON.stringify(resp);
  }
}

// Helper: intentar extraer solo el JSON de un texto
function extractJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  return text.substring(start, end + 1);
}

// POST /api/anomalies/analyze-one
router.post("/analyze-one", async (req, res) => {
  try {
    const { logId } = req.body;
    if (!logId) {
      return res.status(400).json({ error: "Falta el ID del log" });
    }

    const log = await Log.findByPk(logId);
    if (!log) {
      return res.status(404).json({ error: "No se encontró la anomalía" });
    }

 // Prompt para que la IA devuelva JSON ESTRUCTURADO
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

    const response = await openai.responses.create({
      model: process.env.OPENAI_MODEL,
      input: prompt,
    });

    const rawText = extractTextFromResponse(response);
    const jsonText = extractJson(rawText);

    if (!jsonText) {
      console.error("❌ No se encontró JSON en la respuesta de IA:", rawText);
      return res
        .status(500)
        .json({ error: "La IA no devolvió JSON válido", raw: rawText });
    }

    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (err) {
      console.error("❌ Error al parsear JSON de IA:", jsonText);
      return res
        .status(500)
        .json({ error: "JSON inválido devuelto por la IA", json: jsonText });
    }

    return res.status(200).json(parsed);
  } catch (err) {
    console.error("💥 Error en análisis IA:", err);
    return res
      .status(500)
      .json({ error: "Error interno en análisis", details: err.message });
  }
});

export default router;
