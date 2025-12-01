import express from "express";
import { sendSlackMessage } from "../services/slackService.js";

const router = express.Router();

router.post("/send", async (req, res) => {
  const { channel, text } = req.body;

  if (!channel || !text) {
    return res.status(400).json({ error: "channel y text son requeridos" });
  }

  try {
    const result = await sendSlackMessage(text, channel);
    res.json({ ok: true, result });
  } catch (err) {
    console.error("Error enviando mensaje a Slack:", err);
    res.status(500).json({ error: "No se pudo enviar el mensaje a Slack" });
  }
});

export default router;
