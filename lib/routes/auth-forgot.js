const crypto = require('node:crypto');
const { getPool, transaction } = require('../db');
const { endpoint, requireMethod, readJson, assertSameOrigin, HttpError, publicUrl } = require('../http');
const { secret, checkAuthRateLimit, hashToken, RESET_MS } = require('../auth');

const validEmail = email => email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

async function sendResetEmail(email, url) {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    throw new HttpError(503, 'Configure RESEND_API_KEY e EMAIL_FROM para habilitar a recuperação por e-mail.');
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [email],
      subject: 'Redefina sua senha do Claquete',
      text: `Use este link para redefinir sua senha. Ele expira em 20 minutos: ${url}`
    }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new HttpError(502, 'O serviço de e-mail não aceitou a mensagem de recuperação.');
}

module.exports = endpoint(async (req, res) => {
  requireMethod(req, 'POST');
  assertSameOrigin(req);
  secret();
  await checkAuthRateLimit(req, 'password-reset-request');

  const body = await readJson(req);
  const email = String(body.email || '').trim().toLowerCase();
  if (!validEmail(email)) throw new HttpError(400, 'Informe um e-mail válido.');

  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction && (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM)) {
    throw new HttpError(503, 'A recuperação por e-mail ainda não está configurada neste servidor.');
  }

  const userResult = await getPool().query('SELECT id FROM users WHERE email = $1', [email]);
  const user = userResult.rows[0];
  if (!user) return { ok: true };

  const token = crypto.randomBytes(32).toString('base64url');
  const resetUrl = publicUrl(`/?reset=${encodeURIComponent(token)}#auto`);
  await transaction(async client => {
    await client.query('DELETE FROM password_resets WHERE user_id = $1', [user.id]);
    await client.query(
      'INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + ($3 * INTERVAL \'1 millisecond\'))',
      [hashToken(token), user.id, RESET_MS]
    );
  });

  if (isProduction) {
    await sendResetEmail(email, resetUrl);
    return { ok: true };
  }
  return { ok: true, resetUrl };
});
