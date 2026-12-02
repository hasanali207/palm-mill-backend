# Quote Requests module (website "Get your quote" + OTP verification)

Customers can't log in, so they never create an `Order` directly. They send a
**QuoteRequest** from the website after verifying their contact with a 6-digit code:
**WhatsApp (default)**, **SMS** as a fallback, or **email**. A sales rep follows up and converts it into a Client + Order.

```
Website form ──► send code ──► enter code ──► submit form ──► QuoteRequest (NEW)
                                                               │ auto-assigned to the sales rep
                                                               │ with the fewest open requests
Dashboard:  NEW → CONTACTED → QUOTED ──► "Convert" ──► Client (found by phone or created)
                                                       + Order (ORD-…)  → status CONVERTED
```

## 1. Install

```bash
npm i nodemailer
npm i -D @types/nodemailer
```
SMS uses the built-in `fetch` (Node 18+). No SDK is needed.

## 2. Prisma

Copy the models and enums from `quoteRequest.prisma` into `schema.prisma`, and add the
four back-relation fields listed at the bottom of that file (User, Client, Order and BlockType). Then:

```bash
npx prisma migrate dev --name quote_requests
```
Already migrated the earlier version? Add `WHATSAPP` to `enum VerificationChannel` and run
`npx prisma migrate dev --name otp_whatsapp`.

## 3. Mount the routes (`src/app/routes/index.ts`)

```ts
import {
  QuoteRequestPublicRoutes,
  QuoteRequestRoutes,
} from "../modules/quoteRequest/quoteRequest.route";

router.use("/public", QuoteRequestPublicRoutes);      // website, no login
router.use("/quote-requests", QuoteRequestRoutes);    // dashboard
```

If the API runs behind a proxy (Nginx, Render, Railway…), add `app.set("trust proxy", 1)`
so `req.ip` is the real visitor IP. The IP rate limits depend on it.

## 4. Environment

```env
# OTP hashing secret (falls back to JWT secret)
OTP_SECRET=long-random-string

# WhatsApp (Meta Cloud API) — default channel once set
WHATSAPP_TOKEN=EAAG…                      # permanent System User token
WHATSAPP_PHONE_NUMBER_ID=1234567890       # ID from WhatsApp Manager, not the number itself
WHATSAPP_OTP_TEMPLATE=gilbrice_otp        # approved AUTHENTICATION template
WHATSAPP_RECEIPT_TEMPLATE=quote_received  # optional UTILITY template, {{1}} = QR number
WHATSAPP_LANG_EN=en_US
WHATSAPP_LANG_FR=fr
# WHATSAPP_DEV_CONSOLE=true               # local: print WhatsApp codes instead of sending

# SMS: console (dev only) | twilio | http
SMS_PROVIDER=http
SMS_API_URL=https://your-sms-gateway/send     # receives JSON {to, message, sender}
SMS_API_KEY=xxxx                              # sent as "Authorization: Bearer xxxx"
SMS_SENDER_ID=GILBRICE
# or Twilio
# SMS_PROVIDER=twilio
# TWILIO_ACCOUNT_SID=… TWILIO_AUTH_TOKEN=… TWILIO_FROM=+1…

# Email (if empty, emails are printed to the console in dev)
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=…
SMTP_PASS=…
MAIL_FROM="Gilbrice Blocks <no-reply@gilbricelogistics.com>"

# Local testing only: return the code in the API response
OTP_DEV_ECHO=true
```

In production, `console` SMS or a missing SMTP config makes `/otp/send` fail with 502. This is on
purpose, so codes are never silently lost.

### WhatsApp setup (one time, Meta)
1. Create a **Meta Business** account, complete **Business verification**, and create an app with the
   **WhatsApp** product.
2. Add a phone number that is **not** used in the normal WhatsApp app, then copy its *Phone number ID*.
3. Create a **System User** in Business Settings, give it the app with `whatsapp_business_messaging`,
   and generate a permanent token. This is `WHATSAPP_TOKEN`.
4. In WhatsApp Manager → Message templates, create:
   - `gilbrice_otp`: category **Authentication**, button **Copy code**, languages *English (US)* + *French*
   - optional `quote_received`: category **Utility**, body e.g.
     "Gilbrice Blocks: request {{1}} received. We'll contact you within 24h." (EN + FR)
5. Until the template is approved, leave the WhatsApp variables empty. The website then shows SMS
   and email only (`/otp/channels` reports `WHATSAPP: false`).

**Good to know:** Meta accepts a send even if the number has no WhatsApp. The failure only comes
later by webhook. That's why the website shows **"Send by SMS instead"** when the resend timer
ends. If the receipt template isn't set, a WhatsApp-verified customer gets the receipt by SMS.

## 5. Public API (website)

### `GET /api/v1/public/quote-requests/otp/channels`
Returns `{ WHATSAPP: true, PHONE: true, EMAIL: true, default: "WHATSAPP" }`, based on what is
configured. The website uses it to decide which options to show.

### `GET /api/v1/public/block-types`
Active blocks with prices, for the "Our blocks" section and the form's select.

### `POST /api/v1/public/quote-requests/otp/send`
```json
{ "channel": "WHATSAPP", "destination": "677 12 34 56", "locale": "FR" }
```
- Returns `{ verificationId, channel, sentTo: "+237 6•• •• •• 56", expiresInSeconds: 600, resendInSeconds: 60 }`.
- `channel` is `WHATSAPP`, `PHONE` (SMS) or `EMAIL`.
- Phone numbers are normalised to `+2376XXXXXXXX`. WhatsApp and SMS need a mobile number (starting with 6).
- Limits: 1 code per minute, 5 per contact per hour, 20 per IP per hour. Going over returns 429.

### `POST /api/v1/public/quote-requests/otp/verify`
```json
{ "verificationId": "…", "code": "123456" }
```
- Returns `{ verificationToken, expiresInSeconds: 1800 }`.
- 5 wrong tries lock the code (429). A code expires after 10 min (410) and can be used only once.

### `POST /api/v1/public/quote-requests`
```json
{
  "fullName": "Jean Fotso",
  "phone": "677123456",
  "email": "jean@example.com",
  "whatsapp": "677123456",
  "city": "Douala",
  "deliveryAddress": "Bonamoussadi, near …",
  "blockSize": "CM15",
  "quantity": 1000,
  "projectDetails": "House foundation…",
  "locale": "FR",
  "verificationToken": "…",
  "idempotencyKey": "uuid-from-browser",
  "website": ""
}
```
- Several blocks at once: send `items: [{ "blockTypeId" | "blockSize", "quantity" }]`.
- `quantity` is optional.
- The verified phone or email **must match** the one in the form. A WhatsApp or SMS code verifies
  `phone`. The token can be used only once.
- `website` is a hidden honeypot field. Bots that fill it get a fake success response and nothing is saved.
- The response contains only `{ requestNumber, status, createdAt }`. The customer also gets an SMS or
  email receipt, and the assigned sales rep gets an email.

## 6. Dashboard API

| Method | Path | Roles | Notes |
|---|---|---|---|
| GET | `/quote-requests/summary` | OWNER, ADMIN, SALES_REP | counts by status |
| GET | `/quote-requests` | same | `searchTerm, status (comma list), source, assignedToId (or "unassigned"), from, to, page, limit, sortBy, sortOrder` |
| GET | `/quote-requests/:id` | same | |
| PATCH | `/quote-requests/:id/assign` | OWNER, ADMIN | `{ salesRepId }`; `null` unassigns |
| PATCH | `/quote-requests/:id/status` | OWNER, ADMIN, SALES_REP | `{ status, reason }`; reason is required for REJECTED |
| POST | `/quote-requests/:id/convert` | OWNER, ADMIN, SALES_REP | creates the Client and Order, see below |

Sales reps only see and act on requests assigned to them.

**Status flow:** NEW → CONTACTED / QUOTED / REJECTED / SPAM. QUOTED → CONTACTED / REJECTED.
A REJECTED request can be reopened (→ CONTACTED). SPAM → NEW. CONVERTED is final.

**Convert body** (all optional):
```json
{
  "clientId": "existing-client-id",
  "clientName": "…", "city": "…", "neighbourhood": "…", "deliveryAddress": "…",
  "items": [{ "blockTypeId": "…", "quantity": 1000, "unitPrice": 350 }],
  "discount": 0, "deliveryFee": 25000,
  "promisedDeliveryDate": "2026-12-01", "deliveryInstructions": "…", "notes": "…"
}
```
- **Client:** if no `clientId` is sent, the client is found by phone (last 9 digits match). If none
  is found, a new client is created (`city` and `deliveryAddress` are needed).
- **Items:** if `items` is not sent, the quote's items are used with each block's `defaultUnitPrice`.
  Every item needs a quantity.
- **Order:** the order is created through `OrderServices.createOrder` with
  `idempotencyKey = "quote:<id>"`, so **pressing Convert twice never makes two orders**.
- **Sales reps:** a sales rep can't convert onto a client owned by another rep, and gets a 403 with
  the client number. Ask an admin to convert those.

All staff actions write to `AuditLog`.

## 7. Website form flow (frontend)

1. The user fills the form, then clicks **Send my request**.
2. The popup shows WhatsApp (recommended), SMS and Email, based on `otp/channels`.
3. A 6-box code input appears with a 60-second resend timer. When it ends and WhatsApp was used,
   "Send by SMS instead" appears.
4. The site calls `otp/verify` and keeps `verificationToken` in memory.
5. The site calls `POST /public/quote-requests` with the form, the token and an `idempotencyKey`
   (generate it once with `crypto.randomUUID()` when the form opens).
6. Show "Request QR-00000012 received — we'll call you within 24h".
