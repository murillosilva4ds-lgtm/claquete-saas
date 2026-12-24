const { getPool } = require('../db');
const { endpoint, requireMethod, assertSameOrigin, cookies } = require('../http');
const { clearSessionCookie, hashToken, SESSION_COOKIE } = require('../auth');

module.exports = endpoint(async (req, res) => {
  requireMethod(req, 'POST');
  assertSameOrigin(req);

  const token = cookies(req)[SESSION_COOKIE];
  if (token) {
    await getPool().query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  }
  clearSessionCookie(req, res);
  return { ok: true };
});
