const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN;
const SLACK_CHANNEL_ID = process.env.SLACK_CHANNEL_ID;

/**
 * Envía un mensaje a Slack usando chat.postMessage
 */
export async function sendSlackMessage(text, channel = SLACK_CHANNEL_ID) {
  if (!SLACK_BOT_TOKEN) {
    console.error("❌ SLACK_BOT_TOKEN no configurado");
    return false;
  }
  if (!channel) {
    console.error("❌ SLACK_CHANNEL_ID no configurado");
    return false;
  }

  console.log(">>> Slack: Enviando mensaje al canal:", channel);

  try {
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

    const data = await response.json();

    if (!data.ok) {
      console.error("❌ Error Slack:", data);
      return false;
    }

    console.log("✅ Slack message sent:", text);
    return true;

  } catch (error) {
    console.error("🔥 Error Slack API:", error);
    return false;
  }
}
