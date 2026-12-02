"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendContactEmail = void 0;
const mailer_1 = require("../mailer");
const sendContactEmail = async (payload) => {
    const subject = payload.subject?.trim() || "New Contact Request";
    const html = `
    <div style="
      font-family: Arial, sans-serif;
      background: #f8fafc;
      padding: 30px;
    ">
      <div style="
        max-width: 600px;
        margin: auto;
        background: #ffffff;
        border-radius: 16px;
        overflow: hidden;
        border: 1px solid #e2e8f0;
      ">

        <div style="
          background: linear-gradient(135deg, #2563eb, #06b6d4);
          padding: 28px;
          color: white;
        ">
          <h2 style="
            margin: 0;
            font-size: 24px;
          ">
            New Contact Request
          </h2>

          <p style="
            margin: 8px 0 0;
            opacity: 0.9;
          ">
            Gilbrice Logistics Website
          </p>
        </div>

        <div style="padding: 28px;">

          <div style="margin-bottom: 18px;">
            <p style="
              margin: 0 0 5px;
              color: #64748b;
              font-size: 13px;
            ">
              Name
            </p>

            <p style="
              margin: 0;
              color: #0f172a;
              font-weight: 600;
            ">
              ${payload.name}
            </p>
          </div>

          <div style="margin-bottom: 18px;">
            <p style="
              margin: 0 0 5px;
              color: #64748b;
              font-size: 13px;
            ">
              Email
            </p>

            <p style="
              margin: 0;
              color: #2563eb;
              font-weight: 600;
            ">
              ${payload.email}
            </p>
          </div>

          <div style="margin-bottom: 18px;">
            <p style="
              margin: 0 0 5px;
              color: #64748b;
              font-size: 13px;
            ">
              Subject
            </p>

            <p style="
              margin: 0;
              color: #0f172a;
              font-weight: 600;
            ">
              ${subject}
            </p>
          </div>

          <div style="
            margin-top: 24px;
            padding: 18px;
            background: #f8fafc;
            border-radius: 12px;
            border: 1px solid #e2e8f0;
          ">
            <p style="
              margin: 0 0 8px;
              color: #64748b;
              font-size: 13px;
            ">
              Message
            </p>

            <p style="
              margin: 0;
              color: #334155;
              line-height: 1.7;
              white-space: pre-line;
            ">
              ${payload.message}
            </p>
          </div>

          <div style="
            margin-top: 28px;
            padding-top: 18px;
            border-top: 1px solid #e2e8f0;
          ">
            <p style="
              margin: 0;
              color: #94a3b8;
              font-size: 12px;
            ">
              This message was submitted through the Gilbrice Logistics
              website contact form.
            </p>
          </div>

        </div>
      </div>
    </div>
  `;
    await (0, mailer_1.sendEmail)({
        to: process.env.CONTACT_RECEIVER_EMAIL,
        subject: `[Website Contact] ${subject}`,
        html,
    });
};
exports.sendContactEmail = sendContactEmail;
