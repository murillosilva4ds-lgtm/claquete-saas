const crypto = require('node:crypto');
const { getPool, transaction } = require('../db');
const { endpoint, requireMethod, readJson, assertSameOrigin, HttpError } = require('../http');
const { secret, checkAuthRateLimit, hashPassword, createSession, setSessionCookie, authResponse } = require('../auth');

const validEmail = email => email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

module.exports = endpoint(async (req, res) => {
  requireMethod(req, 'POST');
  assertSameOrigin(req);
  secret();
  await checkAuthRateLimit(req, 'register');

  const body = await readJson(req);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!validEmail(email) || password.length < 10 || password.length > 1024) {
    throw new HttpError(400, 'Informe um e-mail válido e uma senha com pelo menos 10 caracteres.');
  }

  const passwordHash = await hashPassword(password);
  let created;
  try {
    created = await transaction(async client => {
      const userResult = await client.query(
        'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, role',
        [email, passwordHash]
      );
      const user = userResult.rows[0];
      await client.query(
        `INSERT INTO subscriptions (user_id, plan, status, trial_started_at, trial_ends_at)
         VALUES ($1, 'trial', 'trialing', NOW(), NOW() + INTERVAL '7 days')`,
        [user.id]
      );
      const session = await createSession(client, user.id);
      return { user, session };
    });
  } catch (error) {
    if (error.code === '23505') throw new HttpError(409, 'Este e-mail já está cadastrado.');
    throw error;
  }

  setSessionCookie(req, res, created.session);
  const subscription = await getPool().query(
    `SELECT plan, status, trial_started_at, trial_ends_at, current_period_end
       FROM subscriptions WHERE user_id = $1`,
    [created.user.id]
  );
  return {
    ok: true,
    ...authResponse({ ...created.user, ...subscription.rows[0] })
  };
});
