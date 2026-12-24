const crypto = require('node:crypto');
const { getPool } = require('../db');
const { endpoint, requireMethod, readJson, assertSameOrigin, HttpError } = require('../http');
const { requireAuth } = require('../auth');
const { createCharge } = require('../../vexapay');

const PRO_AMOUNT_CENTS = 6000;
const PRO_CURRENCY = 'BRL';

function validCpf(value) {
  const cpf = String(value || '').replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  for (let index = 9; index < 11; index++) {
    let sum = 0;
    for (let digit = 0; digit < index; digit++) sum += Number(cpf[digit]) * (index + 1 - digit);
    if (((sum * 10) % 11) % 10 !== Number(cpf[index])) return false;
  }
  return true;
}

module.exports = endpoint(async req => {
  requireMethod(req, 'POST');
  assertSameOrigin(req);
  const user = await requireAuth(req);
  const body = await readJson(req);
  const name = String(body.name || '').trim();
  const document = String(body.document || '').replace(/\D/g, '');
  if (name.length < 2 || name.length > 150 || !validCpf(document)) {
    throw new HttpError(400, 'Informe o nome do pagador e um CPF válido.');
  }
  if (!process.env.VEXAPAY_API_BASE_URL) {
    throw new HttpError(503, 'Configure VEXAPAY_API_BASE_URL com o endereço HTTPS oficial da API.');
  }
  if (!process.env.VEXAPAY_CLIENT_ID || !process.env.VEXAPAY_CLIENT_SECRET) {
    throw new HttpError(503, 'As credenciais da Vexa Pay não estão configuradas no servidor.');
  }

  const externalId = `claquete-${user.id}-${crypto.randomUUID()}`;
  const pool = getPool();
  await pool.query(
    `INSERT INTO checkout_attempts (external_id, user_id, status)
     VALUES ($1, $2, 'pending')`,
    [externalId, user.id]
  );

  try {
    const charge = await createCharge({
      baseUrl: process.env.VEXAPAY_API_BASE_URL,
      clientId: process.env.VEXAPAY_CLIENT_ID,
      clientSecret: process.env.VEXAPAY_CLIENT_SECRET,
      payload: {
        amount: PRO_AMOUNT_CENTS / 100,
        currency: PRO_CURRENCY,
        external_id: externalId,
        payer: { name, document },
        description: 'Assinatura Claquete Pro mensal'
      }
    });
    await pool.query(
      'UPDATE checkout_attempts SET provider_charge_id = $1, updated_at = NOW() WHERE external_id = $2',
      [charge.id || null, externalId]
    );
    return { url: charge.url };
  } catch (error) {
    await pool.query(
      `UPDATE checkout_attempts SET status = 'expired', updated_at = NOW() WHERE external_id = $1`,
      [externalId]
    );
    if (error.status) throw error;
    throw new HttpError(502, error.message || 'Não foi possível iniciar o checkout da Vexa Pay.');
  }
});
