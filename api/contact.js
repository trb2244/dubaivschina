import dns from "dns/promises";
import nodemailer from "nodemailer";

function countryFlag(code) {
  if (!code || code.length !== 2 || code === "Unknown") return "🌍";
  return code
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
}

async function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!emailRegex.test(email)) return false;

  const domain = email.split("@")[1].toLowerCase();
  const blockedDomains = new Set(["example.com", "example.org", "example.net", "test.com"]);
  if (blockedDomains.has(domain)) return false;

  try {
    const records = await dns.resolveMx(domain);
    return (
      Array.isArray(records) &&
      records.some((r) => r.exchange && r.exchange.trim() !== "" && r.exchange.trim() !== ".")
    );
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { name, email, subject, message, company, recaptchaToken } = req.body || {};

  // Honeypot spam trap
  if (company) {
    return res.status(200).json({ ok: true });
  }

  if (!name || !email || !message) {
    return res.status(400).json({ error: "Missing required fields." });
  }

  // 1. Verify Google reCAPTCHA
  const secretKey = process.env.RECAPTCHA_SECRET_KEY;
  if (secretKey) {
    if (!recaptchaToken) {
      return res.status(400).json({ error: "Please complete the reCAPTCHA verification." });
    }
    try {
      const verifyRes = await fetch("https://www.google.com/recaptcha/api/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: secretKey,
          response: recaptchaToken,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyData.success) {
        return res.status(400).json({ error: "reCAPTCHA verification failed. Please try again." });
      }
    } catch {
      return res.status(500).json({ error: "Could not verify reCAPTCHA. Please try again." });
    }
  }

  // 2. Validate email format and MX records
  const cleanEmail = String(email).trim();
  const valid = await isValidEmail(cleanEmail);
  if (!valid) {
    return res.status(400).json({ error: "Please enter a valid email address that can receive mail." });
  }

  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "Unknown";
  const city = decodeURIComponent(req.headers["x-vercel-ip-city"] || "Unknown");
  const region = req.headers["x-vercel-ip-country-region"] || "";
  const country = req.headers["x-vercel-ip-country"] || "Unknown";
  const flag = countryFlag(country);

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

  // 3. Send Telegram alert
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (token && chatId) {
    const tgText = [
      `📩 New Enquiry - DAHMSLAW`,
      ``,
      `👤 Name: ${name}`,
      `✉️ Email: ${cleanEmail}`,
      `📌 Subject: ${subject || "Website Enquiry"}`,
      ``,
      `💬 Message:`,
      `${message}`,
      ``,
      `📍 Location: ${flag} ${city}${region ? `, ${region}` : ""}, ${country}`,
      `🌐 IP: ${ip}`,
      `🇬🇭 Ghana: ${ghanaTime}`,
      `🇺🇸 Utah:  ${utahTime}`,
    ].join("\n");

    const chatIds = chatId.split(",").map((id) => id.trim()).filter(Boolean);
    await Promise.all(
      chatIds.map((id) =>
        fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: id,
            text: tgText,
          }),
        }).catch(() => {})
      )
    );
  }

  // 4. Send email + auto-reply via Purelymail SMTP (no em dashes)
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

    await transporter.sendMail({
      from: `"DAHMSLAW Website" <${smtpUser}>`,
      to: "info@dahmslaw.com",
      replyTo: cleanEmail,
      subject: subject ? `[DAHMSLAW] ${subject}` : `Website Enquiry - ${name}`,
      text: `Name: ${name}\nEmail: ${cleanEmail}\nLocation: ${city}, ${country}\nIP: ${ip}\n\n${message}`,
    });

    await transporter.sendMail({
      from: `"DAHMSLAW" <noreply@dahmslaw.com>`,
      to: cleanEmail,
      subject: "We have received your enquiry - DAHMSLAW",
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
        "",
        "This is an automated message. Please do not reply directly to this email. For urgent follow-ups, write to info@dahmslaw.com.",
      ].join("\n"),
    });
  }

  return res.status(200).json({ ok: true });
}
