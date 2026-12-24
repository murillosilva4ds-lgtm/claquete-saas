module.exports = new Map([
  ['POST /api/auth/register', require('./routes/auth-register')],
  ['POST /api/auth/login', require('./routes/auth-login')],
  ['POST /api/auth/logout', require('./routes/auth-logout')],
  ['POST /api/auth/forgot', require('./routes/auth-forgot')],
  ['POST /api/auth/reset', require('./routes/auth-reset')],
  ['GET /api/session', require('./routes/session')],
  ['GET /api/me', require('./routes/me')],
  ['POST /api/subscription/checkout', require('./routes/subscription-checkout')],
  ['POST /api/vexapay/webhook', require('./routes/vexapay-webhook')]
]);
