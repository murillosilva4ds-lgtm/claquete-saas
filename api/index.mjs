import router from '../lib/api-router.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { sendJson } = require('../lib/http.js');

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const routeValues = url.searchParams.getAll('route');
    const route = routeValues.length === 1 ? routeValues[0] : '';
    const handler = router.get(`${request.method} ${route}`);
    if (!handler) return Response.json({ error: 'Rota não encontrada.' }, { status: 404 });

    let rawBody;
    if (!['GET', 'HEAD'].includes(request.method)) {
      if (Number(request.headers.get('content-length') || 0) > 1024 * 1024) {
        return Response.json({ error: 'O envio ultrapassou o limite permitido.' }, { status: 413 });
      }
      rawBody = Buffer.from(await request.arrayBuffer());
      if (rawBody.length > 1024 * 1024) {
        return Response.json({ error: 'O envio ultrapassou o limite permitido.' }, { status: 413 });
      }
    }

    const headers = Object.fromEntries(request.headers.entries());
    const req = {
      method: request.method,
      url: request.url,
      headers,
      body: rawBody,
      rawBody,
      query: { route },
      socket: { encrypted: url.protocol === 'https:' }
    };
    const responseHeaders = new Headers();
    let responseBody;
    let statusCode = 200;
    let ended = false;
    const res = {
      get headersSent() { return ended; },
      get writableEnded() { return ended; },
      get statusCode() { return statusCode; },
      set statusCode(value) { statusCode = value; },
      setHeader(name, value) { responseHeaders.set(name, String(value)); },
      end(value = '') {
        responseBody = value;
        ended = true;
      }
    };

    await handler(req, res);
    if (!ended) sendJson(res, 500, { error: 'A função não concluiu a resposta.' });
    return new Response(responseBody, { status: statusCode, headers: responseHeaders });
  }
};
