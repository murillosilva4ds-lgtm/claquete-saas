const { endpoint, requireMethod } = require('../http');
const { requirePaid, authResponse } = require('../auth');

module.exports = endpoint(async req => {
  requireMethod(req, 'GET');
  const context = await requirePaid(req);
  return authResponse(context);
});
