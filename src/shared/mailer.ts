import nodemailer from "nodemailer";

// ============================================================
// TRANSPORTER (env theke config)
// ============================================================

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_SECURE === "true", // true hole 465, false hole 587
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// ============================================================
// TYPES
// ============================================================

type SendEmailPayload = {
  to: string;
  subject: string;
  html: string;
};

// ============================================================
// BASE SEND FUNCTION (reusable — jekono email er jonno)
// ============================================================

export const sendEmail = async (payload: SendEmailPayload) => {
  try {
    await transporter.sendMail({
      from:
        process.env.SMTP_FROM ||
        `"Gilbrice Logistics" <${process.env.SMTP_USER}>`,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
    });
  } catch (error) {
    // Email fail hole caller ke bola hobe, kintu eta throw kore
    // caller er main flow (DB transaction) ke break kora uchit na.
    console.error(`Failed to send email to ${payload.to}:`, error);
    throw error;
  }
};
