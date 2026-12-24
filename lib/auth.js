const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { getPool } = require('./db');
const { cookies, HttpError } = require('./http');

const scrypt = promisify(crypto.scrypt);
const SESSION_COOKIE = 'claquete_session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const RESET_MS = 20 * 60 * 1000;

function secret() {
  const value = process.env.AUTH_SECRET || '';
  if (value.length < 32) {
    throw new HttpError(503, 'Configure AUTH_SECRET com pelo menos 32 caracteres.');
  }
  return value;
}

function hashToken(token) {
  return crypto.createHmac('sha256', secret()).update(token).digest('hex');
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [algorithm, saltHex, digestHex] = String(stored || '').split('$');
  if (algorithm !== 'scrypt' || !/^[a-f\d]{32}$/i.test(saltHex || '') || !/^[a-f\d]{128}$/i.test(digestHex || '')) {
    return false;
  }
  const derived = await scrypt(password, Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(derived, Buffer.from(digestHex, 'hex'));
}

async function createSession(client, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await client.query('DELETE FROM sessions WHERE expires_at <= NOW()');
  await client.query(
    'INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, hashToken(token), expiresAt]
  );
  return { token, expiresAt };
}

async function checkAuthRateLimit(req, scope, limit = 30) {
  const forwarded = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const address = forwarded || req.socket?.remoteAddress || 'unknown';
  const identityHash = hashToken(`${scope}:${address}`);
  const result = await getPool().query(
    `INSERT INTO auth_rate_limits (scope, identity_hash, window_started_at, attempts)
     VALUES ($1, $2, NOW(), 1)
     ON CONFLICT (scope, identity_hash) DO UPDATE
       SET attempts = CASE
             WHEN auth_rate_limits.window_started_at <= NOW() - INTERVAL '15 minutes' THEN 1
             ELSE auth_rate_limits.attempts + 1
           END,
           window_started_at = CASE
             WHEN auth_rate_limits.window_started_at <= NOW() - INTERVAL '15 minutes' THEN NOW()
             ELSE auth_rate_limits.window_started_at
           END
     RETURNING attempts`,
    [scope, identityHash]
  );
  if (result.rows[0].attempts > limit) {
    throw new HttpError(429, 'Muitas tentativas. Aguarde 15 minutos.');
  }
}

function setSessionCookie(req, res, session) {
  const isSecure = process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
  const maxAge = Math.max(0, Math.floor((session.expiresAt.getTime() - Date.now()) / 1000));
  res.setHeader('set-cookie', `${SESSION_COOKIE}=${session.token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${isSecure ? '; Secure' : ''}`);
}

function clearSessionCookie(req, res) {
  const isSecure = process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('set-cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${isSecure ? '; Secure' : ''}`);
}

function subscriptionAccess(subscription) {
  if (!subscription) return false;
  const until = subscription.status === 'trialing'
    ? subscription.trial_ends_at
    : subscription.status === 'active'
      ? subscription.current_period_end
      : null;
  return Boolean(until && new Date(until).getTime() > Date.now());
}

async function getAuthContext(req) {
  const token = cookies(req)[SESSION_COOKIE];
  if (!token) return null;

  const result = await getPool().query(
    `SELECT u.id, u.email, u.role, s.id AS session_id, s.expires_at,
            sub.plan, sub.status, sub.trial_started_at, sub.trial_ends_at, sub.current_period_end
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN subscriptions sub ON sub.user_id = u.id
      WHERE s.token_hash = $1 AND s.expires_at > NOW()
      LIMIT 1`,
    [hashToken(token)]
  );
  const context = result.rows[0];
  if (!context) return null;

  const trialExpired = context.status === 'trialing' &&
    (!context.trial_ends_at || new Date(context.trial_ends_at).getTime() <= Date.now());
  const proExpired = context.status === 'active' &&
    (!context.current_period_end || new Date(context.current_period_end).getTime() <= Date.now());
  if (trialExpired || proExpired) {
    const updated = await getPool().query(
      `UPDATE subscriptions SET status = 'expired', updated_at = NOW()
        WHERE user_id = $1 RETURNING plan, status, trial_started_at, trial_ends_at, current_period_end`,
      [context.id]
    );
    Object.assign(context, updated.rows[0]);
  }

  return context;
}

async function requireAuth(req) {
  const context = await getAuthContext(req);
  if (!context) throw new HttpError(401, 'Entre na sua conta.');
  return context;
}

async function requirePaid(req) {
  const context = await requireAuth(req);
  if (!subscriptionAccess(context)) {
    throw new HttpError(402, 'Seu período de acesso terminou. Assine o plano Pro para continuar.');
  }
  return context;
}

function authResponse(context) {
  const subscription = context.plan ? {
    plan: context.plan,
    status: context.status,
    trial_started_at: context.trial_started_at,
    trial_ends_at: context.trial_ends_at,
    current_period_end: context.current_period_end,
    has_access: subscriptionAccess(context)
  } : { status: 'expired', has_access: false };
  return {
    user: { email: context.email, role: context.role },
    subscription
  };
}

module.exports = {
  SESSION_COOKIE,
  RESET_MS,
  secret,
  hashToken,
  hashPassword,
  verifyPassword,
  createSession,
  checkAuthRateLimit,
  setSessionCookie,
  clearSessionCookie,
  getAuthContext,
  requireAuth,
  requirePaid,
  authResponse,
  subscriptionAccess
};
