import nodemailer, { type Transporter } from "nodemailer";

/* ==========================================================================
   Message sender for OTP codes and quote notifications.

   ENV
   ---------------------------------------------------------------------------
   WHATSAPP (Meta WhatsApp Cloud API) — preferred channel
     WHATSAPP_TOKEN            permanent system-user access token
     WHATSAPP_PHONE_NUMBER_ID  the sender number's ID (not the phone number)
     WHATSAPP_OTP_TEMPLATE     approved AUTHENTICATION template name
                               (body "{{1}} is your verification code" + Copy-code button)
     WHATSAPP_RECEIPT_TEMPLATE optional UTILITY template, body param {{1}} = QR number
     WHATSAPP_LANG_EN / WHATSAPP_LANG_FR   template language codes (default en_US / fr)
     WHATSAPP_API_VERSION      default v21.0
     WHATSAPP_DEV_CONSOLE=true print WhatsApp codes to the console (dev only)

   SMS_PROVIDER = console | twilio | http         (default: console)
     twilio → TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
     http   → SMS_API_URL, SMS_API_KEY, SMS_SENDER_ID
              POST {to, message, sender} with "Authorization: Bearer <key>"
              (works with most Cameroon SMS gateways / custom proxy)

   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
     If SMTP_HOST is empty, emails are only printed to the console.

   "console" is only allowed outside production, so a misconfigured server
   never silently drops verification codes.
   ========================================================================== */

type Lang = "EN" | "FR";

const isProd = process.env.NODE_ENV === "production";

// ---------------------------------------------------------------- SMS

const sendSms = async (to: string, message: string) => {
  const provider = (process.env.SMS_PROVIDER || "console").toLowerCase();

  if (provider === "console") {
    if (isProd) {
      throw new Error("SMS_PROVIDER is not configured for production");
    }
    console.log(`[SMS → ${to}] ${message}`);
    return;
  }

  if (provider === "twilio") {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_FROM;
    if (!sid || !token || !from) throw new Error("Twilio env vars missing");

    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ To: to, From: from, Body: message }),
      },
    );
    if (!res.ok)
      throw new Error(`Twilio error ${res.status}: ${await res.text()}`);
    return;
  }

  if (provider === "http") {
    const url = process.env.SMS_API_URL;
    if (!url) throw new Error("SMS_API_URL is missing");

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.SMS_API_KEY && {
          Authorization: `Bearer ${process.env.SMS_API_KEY}`,
        }),
      },
      body: JSON.stringify({
        to,
        message,
        sender: process.env.SMS_SENDER_ID || "GILBRICE",
      }),
    });
    if (!res.ok)
      throw new Error(`SMS gateway error ${res.status}: ${await res.text()}`);
    return;
  }

  throw new Error(`Unknown SMS_PROVIDER "${provider}"`);
};

// ---------------------------------------------------------------- WHATSAPP

const waConfigured = () =>
  !!(
    process.env.WHATSAPP_TOKEN &&
    process.env.WHATSAPP_PHONE_NUMBER_ID &&
    process.env.WHATSAPP_OTP_TEMPLATE
  );

const waDevConsole = () =>
  !isProd && process.env.WHATSAPP_DEV_CONSOLE === "true";

const waLang = (lang: Lang) =>
  lang === "FR"
    ? process.env.WHATSAPP_LANG_FR || "fr"
    : process.env.WHATSAPP_LANG_EN || "en_US";

/**
 * Sends an approved template message.
 * NOTE: Meta accepts the request even when the number has no WhatsApp —
 * the failure only arrives later via webhook. That is why the website
 * offers "Send by SMS instead" after the resend timer.
 */
const sendWhatsAppTemplate = async (
  to: string,
  template: string,
  lang: Lang,
  components: unknown[],
) => {
  const version = process.env.WHATSAPP_API_VERSION || "v21.0";
  const res = await fetch(
    `https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: to.replace(/\D/g, ""), // Meta wants digits only, with country code
        type: "template",
        template: {
          name: template,
          language: { code: waLang(lang) },
          components,
        },
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`WhatsApp error ${res.status}: ${await res.text()}`);
  }
};

const sendWhatsAppCode = async (to: string, code: string, lang: Lang) => {
  if (!waConfigured()) {
    if (waDevConsole()) {
      console.log(`[WHATSAPP → ${to}] code ${code}`);
      return;
    }
    throw new Error("WhatsApp is not configured");
  }

  // Authentication template: code goes in the body AND in the copy-code button
  await sendWhatsAppTemplate(to, process.env.WHATSAPP_OTP_TEMPLATE!, lang, [
    { type: "body", parameters: [{ type: "text", text: code }] },
    {
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: code }],
    },
  ]);
};

// ---------------------------------------------------------------- EMAIL

let transporter: Transporter | null = null;

const getTransporter = () => {
  if (!process.env.SMTP_HOST) return null;
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }
  return transporter;
};

const sendEmail = async (
  to: string,
  subject: string,
  text: string,
  html: string,
) => {
  const t = getTransporter();
  if (!t) {
    if (isProd) throw new Error("SMTP is not configured for production");
    console.log(`[EMAIL → ${to}] ${subject}\n${text}`);
    return;
  }
  await t.sendMail({
    from:
      process.env.MAIL_FROM ||
      "Gilbrice Blocks <no-reply@gilbricelogistics.com>",
    to,
    subject,
    text,
    html,
  });
};

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

const emailLayout = (title: string, body: string) => `
<div style="font-family:Arial,Helvetica,sans-serif;background:#faf7f3;padding:24px">
  <div style="max-width:480px;margin:auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #ebe4db">
    <div style="background:#1c1713;color:#fff;padding:18px 24px;font-weight:700;font-size:16px">
      Gilbrice <span style="color:#f26b1d">Blocks</span>
    </div>
    <div style="padding:24px;color:#1f1a16;font-size:14px;line-height:1.6">
      <h2 style="margin:0 0 12px;font-size:18px">${title}</h2>
      ${body}
    </div>
  </div>
</div>`;

// ---------------------------------------------------------------- PUBLIC API

export type OtpChannel = "WHATSAPP" | "PHONE" | "EMAIL";

/** Which channels the website may offer right now. */
export const availableChannels = () => {
  const smsProvider = (process.env.SMS_PROVIDER || "console").toLowerCase();
  return {
    WHATSAPP: waConfigured() || waDevConsole(),
    PHONE: smsProvider !== "console" || !isProd,
    EMAIL: !!process.env.SMTP_HOST || !isProd,
  };
};

export const OtpSender = {
  async sendCode(channel: OtpChannel, to: string, code: string, lang: Lang) {
    const minutes = 10;
    if (channel === "WHATSAPP") {
      return sendWhatsAppCode(to, code, lang);
    }
    if (channel === "PHONE") {
      const msg =
        lang === "FR"
          ? `Gilbrice Blocks: votre code de vérification est ${code}. Valide ${minutes} min. Ne le partagez pas.`
          : `Gilbrice Blocks: your verification code is ${code}. Valid for ${minutes} min. Do not share it.`;
      return sendSms(to, msg);
    }

    const subject =
      lang === "FR" ? "Votre code de vérification" : "Your verification code";
    const text =
      lang === "FR"
        ? `Votre code est ${code}. Il expire dans ${minutes} minutes.`
        : `Your code is ${code}. It expires in ${minutes} minutes.`;
    const html = emailLayout(
      subject,
      `<p>${lang === "FR" ? "Utilisez ce code pour envoyer votre demande de devis :" : "Use this code to send your quote request:"}</p>
       <p style="font-size:30px;font-weight:700;letter-spacing:8px;color:#f26b1d;margin:16px 0">${code}</p>
       <p style="color:#7a7066">${text}</p>`,
    );
    return sendEmail(to, subject, text, html);
  },

  /** Confirmation to the customer after the request is saved. */
  async sendReceipt(
    channel: OtpChannel,
    to: string,
    requestNumber: string,
    lang: Lang,
  ) {
    if (channel === "WHATSAPP") {
      const template = process.env.WHATSAPP_RECEIPT_TEMPLATE;
      if (waConfigured() && template) {
        return sendWhatsAppTemplate(to, template, lang, [
          { type: "body", parameters: [{ type: "text", text: requestNumber }] },
        ]);
      }
      // no receipt template approved yet → fall through to SMS
    }
    if (channel === "PHONE" || channel === "WHATSAPP") {
      const msg =
        lang === "FR"
          ? `Gilbrice Blocks: demande ${requestNumber} reçue. Notre équipe vous contactera sous 24h.`
          : `Gilbrice Blocks: request ${requestNumber} received. Our team will contact you within 24h.`;
      return sendSms(to, msg);
    }
    const subject =
      lang === "FR"
        ? `Demande de devis ${requestNumber} reçue`
        : `Quote request ${requestNumber} received`;
    const text =
      lang === "FR"
        ? `Merci ! Nous avons bien reçu votre demande ${requestNumber}. Notre équipe vous contactera sous 24 heures.`
        : `Thank you! We received your request ${requestNumber}. Our team will contact you within 24 hours.`;
    return sendEmail(to, subject, text, emailLayout(subject, `<p>${text}</p>`));
  },

  /** Heads-up for the sales rep the request was assigned to. */
  async notifyStaff(
    to: string,
    info: {
      requestNumber: string;
      fullName: string;
      phone: string;
      summary: string;
    },
  ) {
    const subject = `New quote request ${info.requestNumber}`;
    const text = `${info.fullName} (${info.phone}) asked for: ${info.summary}`;
    return sendEmail(
      to,
      subject,
      text,
      emailLayout(
        subject,
        `<p><strong>${escapeHtml(info.fullName)}</strong> — ${escapeHtml(info.phone)}</p><p>${escapeHtml(info.summary)}</p>
         <p style="color:#7a7066">Open the dashboard → Quote Requests to follow up.</p>`,
      ),
    );
  },
};
