import "dotenv/config";

const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN;
const SLACK_CHANNEL_ID = process.env.SLACK_CHANNEL_ID;

/**
 * Envía un mensaje a Slack usando chat.postMessage
 */
export async function sendSlackMessage(text, channel = SLACK_CHANNEL_ID) {
  console.log('═══════════════════════════════════════════════════');
  console.log('📨 SLACK SERVICE - INICIO');
  console.log('═══════════════════════════════════════════════════');

  if (!SLACK_BOT_TOKEN) {
    console.error("❌ SLACK_BOT_TOKEN no configurado en .env");
    console.log('═══════════════════════════════════════════════════\n');
    return false;
  }

  if (!channel) {
    console.error("❌ SLACK_CHANNEL_ID no configurado");
    console.log('═══════════════════════════════════════════════════\n');
    return false;
  }

  console.log("✅ Configuración de Slack:");
  console.log("   - Token:", SLACK_BOT_TOKEN.substring(0, 15) + "...");
  console.log("   - Canal:", channel);
  console.log("   - Mensaje:", text.substring(0, 100) + "...");

  try {
    console.log("🚀 Enviando request a Slack API...");

    const response = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${SLACK_BOT_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        channel,
        text
      })
    });

    console.log("📥 Respuesta HTTP recibida, status:", response.status);

    const data = await response.json();
    
    console.log("📦 Respuesta de Slack API:", JSON.stringify(data, null, 2));

    if (!data.ok) {
      console.error("❌ Error de Slack API:");
      console.error("   - Error:", data.error);
      console.error("   - Mensaje:", data.message || "Sin mensaje");
      console.error("   - Respuesta completa:", data);
      console.log('═══════════════════════════════════════════════════\n');
      return false;
    }

    console.log("✅ ¡Mensaje enviado exitosamente!");
    console.log("   - Timestamp:", data.ts);
    console.log("   - Canal:", data.channel);
    console.log('═══════════════════════════════════════════════════\n');
    return true;

  } catch (error) {
    console.error("🔥 EXCEPCIÓN EN SLACK SERVICE:");
    console.error("   - Tipo:", error.name);
    console.error("   - Mensaje:", error.message);
    console.error("   - Stack:", error.stack);
    console.log('═══════════════════════════════════════════════════\n');
    return false;
  }
}