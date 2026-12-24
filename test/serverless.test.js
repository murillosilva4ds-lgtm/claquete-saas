const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { hashPassword, verifyPassword, hashToken } = require('../lib/auth');

test('password hashes verify without storing the original password', async () => {
  const password = 'local-test-password';
  const stored = await hashPassword(password);
  assert.notEqual(stored, password);
  assert.match(stored, /^scrypt\$[a-f\d]{32}\$[a-f\d]{128}$/);
  assert.equal(await verifyPassword(password, stored), true);
  assert.equal(await verifyPassword('incorrect-password', stored), false);
});

test('session-token hashes require the configured server secret', () => {
  const previous = process.env.AUTH_SECRET;
  try {
    process.env.AUTH_SECRET = 'test-secret-with-more-than-thirty-two-characters';
    const first = hashToken('session-token');
    assert.equal(hashToken('session-token'), first);
    assert.notEqual(hashToken('another-token'), first);
  } finally {
    if (previous === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = previous;
  }
});

test('Vercel web handler verifies webhook bytes before parsing the event', async () => {
  const previous = process.env.VEXAPAY_WEBHOOK_SECRET;
  const secret = 'test-webhook-secret';
  try {
    process.env.VEXAPAY_WEBHOOK_SECRET = secret;
    const { default: api } = await import('../api/index.mjs');
    const rawBody = '{"id":';
    const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const response = await api.fetch(new Request('https://claquete.test/api?route=%2Fapi%2Fvexapay%2Fwebhook', {
      method: 'POST',
      headers: { 'x-vexapay-signature': signature, 'content-type': 'application/json' },
      body: rawBody
    }));
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /JSON/);
  } finally {
    if (previous === undefined) delete process.env.VEXAPAY_WEBHOOK_SECRET;
    else process.env.VEXAPAY_WEBHOOK_SECRET = previous;
  }
});

test('shared Vercel function routes anonymous session checks without connecting to PostgreSQL', async () => {
  const { default: api } = await import('../api/index.mjs');
  const response = await api.fetch(new Request('https://claquete.test/api?route=%2Fapi%2Fsession'));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { authenticated: false });
});
