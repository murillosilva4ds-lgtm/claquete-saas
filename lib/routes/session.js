const { endpoint, requireMethod } = require('../http');
const { getAuthContext, authResponse } = require('../auth');

module.exports = endpoint(async req => {
  requireMethod(req, 'GET');
  const context = await getAuthContext(req);
  return context ? { authenticated: true, ...authResponse(context) } : { authenticated: false };
});
