# ENNOVIUS — Validation & Calibration CRM

Complete lead-to-certificate system for **Ennovius Solutions Pvt. Ltd.** (design document v1.0 by Chatturai Productions).

| Part | Folder | Tech | Live on Railway |
|---|---|---|---|
| API + Web CRM + Client Portal + certificate verify page | `server/` + `web/` | Node/Express, MongoDB (Mongoose), React (Vite) | service **crm** |
| Landing page (website, enquiry form → CRM lead) | `landing/` | Static HTML, zero-dependency Node server | service **landing** |
| Field Engineer Android app (offline) | `mobile/` | React Native (Expo) | build APK with EAS (see below) |
| Database | — | MongoDB | service **MongoDB** |

## What is built

- **7 roles** with role-based menus, dashboards and API permissions (Super Admin, Sales, Operations, Field Engineer, QA, Accounts, Client). Engineers are blocked from the web, clients use the portal only.
- Login by email/mobile + password or mobile OTP, 5-wrong-password lock, 30-min sliding session, force logout, activity log of every login.
- **Leads** (stages, Kanban, timeline, duplicate check by mobile/GSTIN, lost reason mandatory, Excel import, website form)
- **Site survey** → **Quotation builder** (rate card, client contract rates, GST CGST+SGST/IGST auto, discount > 10 % → Admin approval, revisions R1/R2, branded PDF, WhatsApp/email) → **approve with PO & advance → Work Order auto-created** with assets
- **Client master** (company → sites → areas → contacts, who gets what), **Client asset register** (frequency, next due, history, QR sticker printing, Excel import)
- **Schedule** (engineer week/month calendar, clash check, kit validity check, expired master blocks the kit, notifications)
- **Reference / master instruments & kits** (auto status, expiry lock, admin unlock with reason, send-for-cal, impact analysis, usage log)
- **Field app**: my jobs, GPS check-in, kit check, test entry from templates with auto-calculation & pass/fail (velocity/ACPH, PAO, NVPC with ISO 14644-1 locations, recovery, DP, lux/sound, calibration up/down, compressed air, pure steam, temp & RH mapping, CSV checklist), photos, add asset found at site, QR scan, client + engineer signatures, claims with bill photo, offline queue + sync
- **QA review** (maker–checker, checklist, correct-with-reason audit trail, return to engineer, deviation, bulk approve) → **auto certificates** (number series per test type, PDF with instruments used, signatures, **QR verify page**, re-issue versions, ZIP download)
- **Invoice draft auto-created** from approved certificates (no double billing), issue/lock, payments with TDS, part payments, credit notes, overdue reminders, CSV export for Tally/Excel
- **Due reminders & renewals** (60/30/15/0 days, grouped by client+site+service, auto renewal lead with last value, 1-click renewal quote)
- **AMC / rate contracts** (visit plan, WO auto-created 30 days before visit), **Expenses & claims** (engineer → Ops → Accounts), **Documents/SOP**, **Analytics**, **Settings** (company, rate card, test templates & limits, numbering, reminder rules, permissions matrix)
- **Client portal**: dashboard, equipment, certificates (+ZIP for audit), upcoming due (confirm date / request visit), approve quotations, invoices, raise requests

Automations run daily at 07:00 IST (and from the Director dashboard → "Run automations now").

## Environment variables (crm service)

| Variable | Purpose |
|---|---|
| `MONGO_URL` | MongoDB connection (set from the Railway MongoDB service) |
| `JWT_SECRET` | Session signing secret |
| `ADMIN_PASSWORD`, `DEMO_PASSWORD` | Passwords given to the sample users created on first boot |
| `PUBLIC_URL` | Base URL printed in certificate QR codes |
| `SESSION_MINUTES` | Idle timeout (default 30) |
| `SEED=0` | Disable sample data on a fresh database |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | WhatsApp Business Cloud API — without them messages stay in the outbox (Settings › WhatsApp / Email) |
| `DEMO_OTP=1` | Show OTP on screen (testing only — never in production) |

## Sample data

On first boot an empty database is filled with **sample** data taken from the design document (Medisun Pharma, Unicure, Sai Lifecare, Krishna Biotech, Zenith, Aarav Labs, sample engineers, kits, masters). Delete or edit it before go-live.
Test-template acceptance limits are typical industry values — **Ennovius QA must confirm them per their SOPs** (Settings › Test templates).

## Run locally

```bash
# MongoDB running on localhost:27017
cd web && npm install && npm run build      # or: npm run dev (proxies /api to :4000)
cd ../server && npm install && PORT=4000 node src/index.js
```

## Android app (mobile/)

The API URL is in `mobile/app.json` → `expo.extra.apiUrl`.

```bash
cd mobile
npm install
npx expo start                     # try on a phone with a development build
npx eas-cli@latest login           # Expo account (free)
npx eas-cli@latest build -p android --profile preview   # → downloadable .apk
```

Field engineers log in with their own email/mobile and password (only the engineer role can use the app).
