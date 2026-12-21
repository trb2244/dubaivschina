function countryFlag(code) {
  if (!code || code.length !== 2 || code === "Unknown") return "🌍";
  return code
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
}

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
  const flag = countryFlag(country);
  const { page = "/", referrer = "Direct" } = req.body || {};

  const now = new Date();
  const timeOpts = {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  };
  const ghanaTime = now.toLocaleString("en-US", { ...timeOpts, timeZone: "Africa/Accra" });
  const utahTime = now.toLocaleString("en-US", { ...timeOpts, timeZone: "America/Denver" });

  const text = [
    `👀 New Visit - DAHMSLAW`,
    ``,
    `📍 Location: ${flag} ${city}${region ? `, ${region}` : ""}, ${country}`,
    `🌐 IP: ${ip}`,
    `📄 Page: ${page}`,
    `🔗 Referrer: ${referrer || "Direct"}`,
    `📱 Device: ${ua.slice(0, 120)}`,
    ``,
    `🇬🇭 Ghana: ${ghanaTime}`,
    `🇺🇸 Utah:  ${utahTime}`,
  ].join("\n");

  try {
    const chatIds = chatId.split(",").map((id) => id.trim()).filter(Boolean);
    const results = await Promise.all(
      chatIds.map(async (id) => {
        const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: id, text }),
        });
        const tgData = await tgRes.json();
        return { id, ok: tgRes.ok, details: tgData };
      })
    );
    const failed = results.filter((r) => !r.ok);
    if (failed.length === results.length) {
      return res.status(502).json({ error: "Telegram API error", details: failed });
    }
    return res.status(200).json({ ok: true, results });
  } catch (err) {
    return res.status(500).json({ error: "Failed to notify Telegram" });
  }
}
