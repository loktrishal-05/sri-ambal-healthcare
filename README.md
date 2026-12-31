# Sri Ambal Healthcare — Official Website

**Live: https://sri-ambal-healthcare.vercel.app**

Patients can find a department from their symptoms, browse doctors and branches, book an appointment and send a message.

Multi-specialty hospital website for Sri Ambal Healthcare, Chennai.
Branches: Ayapakkam (Main) and Avadi.

## Features
- Appointment booking → saved to Supabase + Google Sheets
- Contact form → saved to Supabase + Google Sheets
- Aria AI chatbot powered by Gemini 3.6 Flash
- Doctor directory with 32 specialists
- Gallery, Blog, Locations, Dashboard pages

## Tech Stack
- Vanilla HTML / CSS / JS (single file, no build step needed)
- Supabase (PostgreSQL database for bookings and contact messages)
- Google Apps Script (live Google Sheets mirror for hospital staff)
- Gemini API (AI chatbot)
- EmailJS (optional booking confirmation emails)
- Deployed on Vercel

## Deployment
Push to this repo. Vercel auto-deploys within ~30 seconds.

Environment variables (Vercel > Project > Settings > Environment Variables):
- `GEMINI_API_KEY`: chatbot (`api/chat.js`)
- `SHEET_WEBHOOK_URL`: Google Apps Script web app URL (`api/sheet.js`). Never put it in `index.html`.

Tests: `node --test tests/*.test.mjs` (Node 22+)

## Database
Supabase project: https://supabase.com/dashboard/project/apnkzhvhqkgopjqcbzbd
Tables: `appointments`, `contact_messages`
Access check: run `supabase/rls_check.sql` in the SQL Editor. Anonymous visitors may only insert.

## Notes
- The Supabase **anon/public** key is safe to include in frontend code (it is designed for this).
- Rotate the Supabase **secret** key immediately if it was ever shared publicly.
- The Gemini API key format should be verified — Google AI Studio keys normally start with `AIza`.
