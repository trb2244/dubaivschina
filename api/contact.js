import nodemailer from "nodemailer";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { name, email, subject, message, company } = req.body || {};

  // Honeypot spam trap — bots fill hidden fields, humans leave it blank
  if (company) {
    return res.status(200).json({ ok: true });
  }

  if (!name || !email || !message) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "Unknown";
  const city = decodeURIComponent(req.headers["x-vercel-ip-city"] || "Unknown");
  const region = req.headers["x-vercel-ip-country-region"] || "";
  const country = req.headers["x-vercel-ip-country"] || "Unknown";
  const time = new Date().toLocaleString("en-US", { timeZone: "America/Denver" });

  // 1. Send Telegram alert
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (token && chatId) {
    const tgText = [
      "📩 *New Enquiry — DAHMSLAW*",
      `*Name:* ${name}`,
      `*Email:* ${email}`,
      `*Subject:* ${subject || "Website Enquiry"}`,
      `*Message:*\n${message}`,
      "",
      `*IP:* \`${ip}\` (${city}${region ? `, ${region}` : ""}, ${country})`,
      `*Time (Utah):* ${time}`,
    ].join("\n");

    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: tgText,
        parse_mode: "Markdown",
      }),
    }).catch(() => {});
  }

  // 2. Send email + auto-reply via Purelymail SMTP
  const smtpUser = process.env.PURELYMAIL_USER;
  const smtpPass = process.env.PURELYMAIL_PASS;

  if (smtpUser && smtpPass) {
    const transporter = nodemailer.createTransport({
      host: "smtp.purelymail.com",
      port: 465,
      secure: true,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    // Notify firm inbox
    await transporter.sendMail({
      from: `"DAHMSLAW Website" <${smtpUser}>`,
      to: "info@dahmslaw.com",
      replyTo: email,
      subject: subject ? `[DAHMSLAW] ${subject}` : `Website Enquiry — ${name}`,
      text: `Name: ${name}\nEmail: ${email}\nIP: ${ip} (${city}, ${country})\n\n${message}`,
    });

    // Auto-reply to visitor
    await transporter.sendMail({
      from: `"DAHMSLAW" <info@dahmslaw.com>`,
      to: email,
      subject: "We have received your enquiry — DAHMSLAW",
      text: [
        `Dear ${name},`,
        "",
        "Thank you for contacting DAHMSLAW. We have received your enquiry and a member of our legal team will review it and respond shortly.",
        "",
        "Please avoid sending confidential or sensitive records until an attorney-client relationship has been formally established.",
        "",
        "Best regards,",
        "DAHMSLAW",
        "3946 W 8700 S, West Jordan, UT 84088",
        "https://dahmslaw.com",
      ].join("\n"),
    });
  }

  return res.status(200).json({ ok: true });
}
