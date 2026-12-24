const { transaction } = require('../db');
const { endpoint, requireMethod, readJson, assertSameOrigin, HttpError } = require('../http');
const { secret, checkAuthRateLimit, hashToken, hashPassword, clearSessionCookie } = require('../auth');

module.exports = endpoint(async (req, res) => {
  requireMethod(req, 'POST');
  assertSameOrigin(req);
  secret();
  await checkAuthRateLimit(req, 'password-reset');

  const body = await readJson(req);
  const token = String(body.token || '');
  const password = String(body.password || '');
  if (!token || password.length < 10 || password.length > 1024) {
    throw new HttpError(400, 'Informe o link e uma senha com pelo menos 10 caracteres.');
  }

  const passwordHash = await hashPassword(password);
  await transaction(async client => {
    const reset = await client.query(
      'SELECT user_id FROM password_resets WHERE token_hash = $1 AND expires_at > NOW() FOR UPDATE',
      [hashToken(token)]
    );
    if (!reset.rows[0]) throw new HttpError(400, 'Link inválido ou expirado. Solicite outro link de recuperação.');
    const userId = reset.rows[0].user_id;
    await client.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [passwordHash, userId]);
    await client.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM password_resets WHERE user_id = $1', [userId]);
  });

  clearSessionCookie(req, res);
  return { ok: true };
});
