const MAX_JSON_BYTES = 64 * 1024;
const MAX_WEBHOOK_BYTES = 1024 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, data) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(data));
}

function endpoint(callback) {
  return async (req, res) => {
    try {
      const result = await callback(req, res);
      if (!res.writableEnded && !res.headersSent) sendJson(res, 200, result ?? { ok: true });
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 500;
      if (error.allowed) res.setHeader('allow', error.allowed);
      if (status >= 500) {
        console.error('API request failed:', error.code || error.name || 'Error');
      }
      sendJson(res, status, {
        error: status >= 500 && status === 500 ? 'Erro interno. Tente novamente.' : error.message,
        ...(status >= 500 && status === 500 ? {} : { erro: error.message })
      });
    }
  };
}

function requireMethod(req, method) {
  if (req.method !== method) {
    const error = new HttpError(405, 'Método não permitido.');
    error.allowed = method;
    throw error;
  }
}

async function readStream(req, maxBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new HttpError(413, 'O envio ultrapassou o limite permitido.');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  if (Number(req.headers['content-length'] || 0) > MAX_JSON_BYTES) {
    throw new HttpError(413, 'O envio ultrapassou o limite permitido.');
  }
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > MAX_JSON_BYTES) throw new HttpError(413, 'O envio ultrapassou o limite permitido.');
      return parseJson(req.body);
    }
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body) > MAX_JSON_BYTES) throw new HttpError(413, 'O envio ultrapassou o limite permitido.');
      return parseJson(Buffer.from(req.body));
    }
    if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) return req.body;
    throw new HttpError(400, 'Corpo JSON inválido.');
  }
  return parseJson(await readStream(req, MAX_JSON_BYTES));
}

function parseJson(buffer) {
  try {
    const parsed = JSON.parse(buffer.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('JSON precisa ser um objeto.');
    }
    return parsed;
  } catch {
    throw new HttpError(400, 'Corpo JSON inválido.');
  }
}

async function readRawBody(req) {
  if (Number(req.headers['content-length'] || 0) > MAX_WEBHOOK_BYTES) {
    throw new HttpError(413, 'O corpo do webhook ultrapassou o limite permitido.');
  }
  if (Buffer.isBuffer(req.rawBody)) {
    if (req.rawBody.length > MAX_WEBHOOK_BYTES) throw new HttpError(413, 'O corpo do webhook ultrapassou o limite permitido.');
    return req.rawBody;
  }
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > MAX_WEBHOOK_BYTES) throw new HttpError(413, 'O corpo do webhook ultrapassou o limite permitido.');
    return req.body;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body) > MAX_WEBHOOK_BYTES) throw new HttpError(413, 'O corpo do webhook ultrapassou o limite permitido.');
    return Buffer.from(req.body);
  }
  if (req.body !== undefined) {
    throw new HttpError(400, 'O corpo bruto do webhook não está disponível.');
  }
  return readStream(req, MAX_WEBHOOK_BYTES);
}

function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map(part => {
    const index = part.indexOf('=');
    if (index < 0) return ['', ''];
    const rawValue = part.slice(index + 1).trim();
    let value = rawValue;
    try { value = decodeURIComponent(rawValue); } catch {}
    return [part.slice(0, index).trim(), value];
  }).filter(([name]) => name));
}

function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;

  let parsedOrigin;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    throw new HttpError(403, 'Origem não permitida.');
  }

  const forwardedHost = req.headers['x-forwarded-host'];
  const requestHost = String(forwardedHost || req.headers.host || '').split(',')[0].trim();
  const forwardedProtocol = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const requestProtocol = forwardedProtocol || (req.socket?.encrypted ? 'https' : 'http');
  const expected = new Set([`${requestProtocol}://${requestHost}`]);
  if (process.env.APP_URL) expected.add(new URL(process.env.APP_URL).origin);
  if (process.env.VERCEL_URL) expected.add(`https://${process.env.VERCEL_URL}`);

  if (!expected.has(parsedOrigin.origin)) throw new HttpError(403, 'Origem não permitida.');
}

function publicUrl(pathname = '/') {
  if (!process.env.APP_URL) {
    throw new HttpError(503, 'Configure APP_URL no servidor.');
  }
  return new URL(pathname, process.env.APP_URL).toString();
}

module.exports = {
  HttpError,
  endpoint,
  sendJson,
  requireMethod,
  readJson,
  readRawBody,
  cookies,
  assertSameOrigin,
  publicUrl
};
