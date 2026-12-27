// node --test tests/*.test.mjs   (Node 22+)
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import handler from '../api/sheet.js';

const booking = { type: 'appointment', booking_ref: 'SAH-123456', patient_name: 'Test Patient', phone: '+91 90000 00000', status: 'pending', age: 30, gender: null };
let sent, ip = 0;
beforeEach(() => {
  sent = [];
  ip++;
  process.env.SHEET_WEBHOOK_URL = 'https://sheet.test/exec';
  globalThis.fetch = async (url, init) => (sent.push({ url, row: JSON.parse(init.body) }), { ok: true });
});
async function call(body, { method = 'POST', origin = 'https://site.test' } = {}) {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method, body, headers: { origin, host: 'site.test', 'x-real-ip': String(ip) } }, res);
  return res.code;
}

test('forwards a valid booking and message, neutralising formulas', async () => {
  assert.equal(await call({ ...booking, complaint: '=IMPORTXML("https://evil.test")' }), 200);
  assert.equal(await call({ type: 'contact_message', full_name: 'A', phone: '9000000000', email: '', message: 'Hi' }), 200);
  assert.equal(sent[0].url, 'https://sheet.test/exec?type=appointment');
  assert.equal(sent[0].row.complaint[0], "'");
  assert.equal(sent[0].row.phone, "'+91 90000 00000");
  assert.equal(sent[0].row.age, '30');
});

test('rejects bad input without calling the sheet', async () => {
  const bad = [undefined, 'text', {}, { type: 'constructor' }, { ...booking, phone: 'abc' }, { ...booking, patient_name: ' ' },
    { ...booking, patient_name: { a: 1 } }];
  for (const body of bad) { ip++; assert.equal(await call(body), 400, JSON.stringify(body)); }
  for (const extra of [{ status: 'confirmed' }, { admin: true }, { complaint: 'x'.repeat(1001) }, { preferred_date: 'soon' }]) {
    ip++;
    assert.equal(await call({ ...booking, ...extra }), 400, JSON.stringify(extra).slice(0, 40));
  }
  assert.equal(sent.length, 0);
});

test('rejects other methods and other sites', async () => {
  assert.equal(await call(booking, { method: 'GET' }), 405);
  for (const origin of ['https://evil.test', 'null', '']) assert.equal(await call(booking, { origin }), 403);
  assert.equal(sent.length, 0);
});

test('limits each visitor to 5 submissions per window', async () => {
  for (let i = 0; i < 5; i++) assert.equal(await call(booking), 200);
  assert.equal(await call(booking), 429);
  ip++;
  assert.equal(await call(booking), 200);
});

test('reports a missing or failing webhook', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 500 });
  assert.equal(await call(booking), 502);
  delete process.env.SHEET_WEBHOOK_URL;
  assert.equal(await call(booking), 500);
});
