import express from 'express';
import OpenAI from 'openai';
import axios from 'axios';
import 'dotenv/config';

const router = express.Router();

// 🧠 Configuración de Azure OpenAI
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: process.env.OPENAI_BASE_URL,
});

const MODEL_NAME = process.env.OPENAI_MODEL || 'gpt-4o-mini';

// 🪵 Configuración de Frida LLMOps
const LOGGING_ENDPOINT = process.env.LOGGING_ENDPOINT;
const APP_ID = process.env.LOGGING_APP_ID;
const API_KEY = process.env.LOGGING_API_KEY;

// Función auxiliar para enviar logs
async function sendLog(payload) {
  try {
    await axios.post(LOGGING_ENDPOINT, payload, {
      headers: {
        'app-id': APP_ID,
        'x-api-key': API_KEY,
        'Content-Type': 'application/json',
      },
    });
    console.log('✅ Log enviado a Frida');
  } catch (error) {
    console.error('⚠️ Error enviando log a Frida:', error.message);
  }
}

router.post('/chat', async (req, res) => {
  const start = Date.now();
  const { message, email = 'user@example.com', userID = 'anon' } = req.body;

  if (!message) {
    return res.status(400).json({ error: 'Falta el mensaje' });
  }

  try {
    // 🔹 Llamada a Azure OpenAI (Responses API)
    const response = await openai.responses.create({
      model: MODEL_NAME,
      input: message,
    });

    const latency = Date.now() - start;
    const completionTokens = response.usage?.completion_tokens || 0;
    const promptTokens = response.usage?.prompt_tokens || 0;
    const totalTokens = response.usage?.total_tokens || completionTokens + promptTokens;
    const reply = response.output_text || JSON.stringify(response.output);

    console.log(`🤖 IA respondió en ${latency}ms`);

    // 🔹 Log de éxito
    const logPayload = {
      completion_tokens: completionTokens,
      createdAt: new Date().toISOString(),
      custom_metrics: { temperature: 0.7 },
      email,
      from_cache: false,
      latency,
      model: MODEL_NAME,
      prompt: message,
      prompt_tokens: promptTokens,
      response: reply,
      status: 'success',
      total_tokens: totalTokens,
      userID,
    };

    sendLog(logPayload);
    res.json({ reply });
  } catch (error) {
    const latency = Date.now() - start;
    console.error('💥 Error en Azure OpenAI:', error.response?.data || error.message);

    const errMsg = error.response?.data || error.message || 'Error desconocido';

    // 🔹 Log de error
    const errorPayload = {
      completion_tokens: 0,
      createdAt: new Date().toISOString(),
      custom_metrics: { temperature: 0.7 },
      email,
      from_cache: false,
      latency,
      model: MODEL_NAME,
      prompt: message,
      prompt_tokens: 0,
      response: JSON.stringify(errMsg),
      status: 'error',
      total_tokens: 0,
      userID,
    };

    sendLog(errorPayload);
    res.status(500).json({ error: 'Error al procesar la solicitud de IA', details: errMsg });
  }
});

export default router;
