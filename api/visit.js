export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const ua = req.headers["user-agent"] || "Unknown";
  if (/bot|crawler|spider|preview|lighthouse/i.test(ua)) {
    return res.status(200).json({ ok: true, skipped: "bot" });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    return res.status(500).json({ error: "Telegram env vars not configured" });
  }

  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "Unknown";
  const city = decodeURIComponent(req.headers["x-vercel-ip-city"] || "Unknown");
  const region = req.headers["x-vercel-ip-country-region"] || "";
  const country = req.headers["x-vercel-ip-country"] || "Unknown";
  const { page = "/", referrer = "Direct" } = req.body || {};
  const time = new Date().toLocaleString("en-US", { timeZone: "America/Denver" });

  const text = [
    "👀 New Visit — DAHMSLAW",
    `IP: ${ip}`,
    `Location: ${city}${region ? `, ${region}` : ""}, ${country}`,
    `Page: ${page}`,
    `Referrer: ${referrer || "Direct"}`,
    `Time (Utah): ${time}`,
    `Device: ${ua.slice(0, 120)}`,
  ].join("\n");

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
    });
    const tgData = await tgRes.json();
    if (!tgRes.ok) {
      return res.status(502).json({ error: "Telegram API error", details: tgData });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: "Failed to notify Telegram" });
  }
}
