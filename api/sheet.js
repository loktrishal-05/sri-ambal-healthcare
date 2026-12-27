// Forwards saved bookings/messages to the hospital's Google Sheet.
// The Apps Script URL lives only in the SHEET_WEBHOOK_URL environment variable.
const text = (max, required = false) => ({ max, required });
const PHONE = { max: 20, required: true, pattern: /^\+?[\d\s()-]{6,20}$/ };
const FIELDS = {
  appointment: {
    booking_ref: { max: 10, required: true, pattern: /^SAH-\d{6}$/ },
    patient_name: text(100, true),
    phone: PHONE,
    speciality: text(80),
    preferred_date: { max: 10, pattern: /^\d{4}-\d{2}-\d{2}$/ },
    status: { max: 7, required: true, pattern: /^pending$/ },
    age: { max: 3, pattern: /^\d{1,3}$/ },
    gender: text(20),
    branch: text(80),
    time_slot: text(40),
    complaint: text(1000),
  },
  contact_message: {
    full_name: text(100, true),
    phone: PHONE,
    email: { max: 254, pattern: /^[^\s@]+@[^\s@]+$/ },
    speciality: text(80),
    message: text(2000),
  },
};

// Returns the clean row, or null when anything is missing, too long, malformed or unknown.
function validate(body) {
  if (!body || typeof body !== 'object' || !Object.hasOwn(FIELDS, body.type)) return null;
  const { type, ...input } = body;
  const fields = FIELDS[type];
  if (Object.keys(input).some((key) => !Object.hasOwn(fields, key))) return null;
  const row = { type };
  for (const [key, rule] of Object.entries(fields)) {
    const raw = input[key] ?? '';
    if (typeof raw !== 'string' && typeof raw !== 'number') return null;
    const value = String(raw).trim();
    if (!value) {
      if (rule.required) return null;
      row[key] = '';
      continue;
    }
    if (value.length > rule.max || (rule.pattern && !rule.pattern.test(value))) return null;
    // A leading ' keeps Sheets from running patient input as a formula.
    row[key] = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  }
  return row;
}

// ponytail: per-instance memory, so each warm serverless instance counts separately.
// Add a Vercel Firewall rate-limit rule on /api/sheet for a hard global cap.
const LIMIT = 5;
const WINDOW_MS = 10 * 60 * 1000;
const hits = new Map();
function limited(ip, now = Date.now()) {
  for (const [key, times] of hits) if (now - times.at(-1) > WINDOW_MS) hits.delete(key);
  const recent = (hits.get(ip) || []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= LIMIT) return true;
  hits.set(ip, [...recent, now]);
  return false;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const origin = req.headers.origin;
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== req.headers.host) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  if (limited(req.headers['x-real-ip'] || 'unknown')) {
    return res.status(429).json({ error: 'Too many requests' });
  }
  let row;
  try {
    row = validate(req.body); // Vercel throws here on malformed JSON
  } catch {
    row = null;
  }
  if (!row) return res.status(400).json({ error: 'Invalid submission' });

  const webhook = process.env.SHEET_WEBHOOK_URL;
  if (!webhook) return res.status(500).json({ error: 'Sheet sync not configured' });
  try {
    const response = await fetch(`${webhook}?type=${row.type}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Sheet sync failed:', error.message); // never log patient data
    return res.status(502).json({ error: 'Sheet sync failed' });
  }
}
