const { getPool } = require('../db');
const { endpoint, requireMethod, readJson, assertSameOrigin, HttpError } = require('../http');
const { secret, checkAuthRateLimit, verifyPassword, createSession, setSessionCookie, authResponse } = require('../auth');

const validEmail = email => email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const DUMMY_HASH = `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`;

module.exports = endpoint(async (req, res) => {
  requireMethod(req, 'POST');
  assertSameOrigin(req);
  secret();
  await checkAuthRateLimit(req, 'login');

  const body = await readJson(req);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!validEmail(email) || !password || password.length > 1024) {
    throw new HttpError(400, 'E-mail ou senha inválidos.');
  }

  const result = await getPool().query(
    'SELECT id, email, role, password_hash FROM users WHERE email = $1',
    [email]
  );
  const user = result.rows[0];
  if (!(await verifyPassword(password, user?.password_hash || DUMMY_HASH)) || !user) {
    throw new HttpError(401, 'E-mail ou senha incorretos.');
  }

  const session = await createSession(getPool(), user.id);
  setSessionCookie(req, res, session);
  const subscription = await getPool().query(
    `SELECT plan, status, trial_started_at, trial_ends_at, current_period_end
       FROM subscriptions WHERE user_id = $1`,
    [user.id]
  );
  return {
    ok: true,
    ...authResponse({ ...user, ...subscription.rows[0] })
  };
});
