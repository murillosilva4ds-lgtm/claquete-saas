const { transaction } = require('../db');
const { endpoint, requireMethod, readRawBody, HttpError } = require('../http');
const { verifyWebhookSignature, normalizeWebhookEvent } = require('../../vexapay');

const PRO_AMOUNT_CENTS = 6000;
const PRO_CURRENCY = 'BRL';
const allowedStatuses = new Set(['active', 'past_due', 'canceled', 'expired']);

module.exports = endpoint(async req => {
  requireMethod(req, 'POST');
  const secret = process.env.VEXAPAY_WEBHOOK_SECRET;
  if (!secret) throw new HttpError(503, 'VEXAPAY_WEBHOOK_SECRET não está configurada.');

  const rawBody = await readRawBody(req);
  if (!verifyWebhookSignature(rawBody, req.headers['x-vexapay-signature'], secret)) {
    throw new HttpError(401, 'Assinatura do webhook inválida.');
  }

  let event;
  try {
    event = normalizeWebhookEvent(JSON.parse(rawBody.toString('utf8')));
  } catch {
    throw new HttpError(400, 'Corpo JSON do webhook inválido.');
  }
  if (!event.id || !event.type) throw new HttpError(400, 'Evento sem identificador ou tipo.');
  if (event.id.length > 250 || event.type.length > 150) throw new HttpError(400, 'Identificador ou tipo do evento inválido.');

  return transaction(async client => {
    const recorded = await client.query(
      `INSERT INTO webhook_events (event_id, event_type)
       VALUES ($1, $2)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING event_id`,
      [event.id, event.type]
    );
    if (!recorded.rowCount) return { ok: true, duplicate: true };
    if (!allowedStatuses.has(event.status)) {
      await client.query('UPDATE webhook_events SET processed_at = NOW() WHERE event_id = $1', [event.id]);
      return { ok: true, ignored: true };
    }

    const attemptResult = event.externalId
      ? await client.query('SELECT * FROM checkout_attempts WHERE external_id = $1 FOR UPDATE', [event.externalId])
      : { rows: [] };
    const subscriptionResult = event.subscriptionId
      ? await client.query('SELECT * FROM subscriptions WHERE provider_subscription_id = $1 FOR UPDATE', [event.subscriptionId])
      : { rows: [] };
    const attempt = attemptResult.rows[0];
    let subscription = subscriptionResult.rows[0];
    const userId = attempt?.user_id || subscription?.user_id || event.userId;
    if (!userId) throw new HttpError(400, 'Evento sem vínculo com uma conta local.');
    if (!attempt && !subscription) throw new HttpError(404, 'Tentativa ou assinatura local não encontrada.');
    if (attempt && event.userId && String(event.userId) !== String(attempt.user_id)) {
      throw new HttpError(400, 'O evento não corresponde ao pagador da cobrança.');
    }

    if (event.status === 'active') {
      if (!attempt) throw new HttpError(400, 'Pagamento aprovado sem uma tentativa de cobrança local correspondente.');
      if (event.amountCents !== PRO_AMOUNT_CENTS || event.currency !== PRO_CURRENCY) {
        throw new HttpError(422, 'Pagamento aprovado com valor ou moeda inesperados.');
      }
      if (attempt.status === 'paid') {
        await client.query('UPDATE webhook_events SET processed_at = NOW() WHERE event_id = $1', [event.id]);
        return { ok: true, duplicate: true };
      }
      const currentSubscription = await client.query(
        'SELECT * FROM subscriptions WHERE user_id = $1 FOR UPDATE',
        [attempt.user_id]
      );
      subscription = currentSubscription.rows[0];
      if (!subscription) throw new HttpError(404, 'Assinatura local não encontrada para o pagamento.');
      const currentPeriodEnd = event.currentPeriodEnd
        ? new Date(event.currentPeriodEnd)
        : new Date(Math.max(
          Date.now(),
          subscription.plan === 'pro' && subscription.status === 'active' && subscription.current_period_end
            ? new Date(subscription.current_period_end).getTime()
            : Date.now()
        ) + 30 * 24 * 60 * 60 * 1000);
      if (!Number.isFinite(currentPeriodEnd.getTime()) || currentPeriodEnd.getTime() <= Date.now()) {
        throw new HttpError(422, 'A cobrança aprovada tem uma vigência inválida.');
      }
      await client.query(
        `UPDATE subscriptions
            SET plan = 'pro', status = 'active',
                provider_subscription_id = COALESCE($1, provider_subscription_id),
                last_checkout_external_id = $2,
                current_period_end = $3, updated_at = NOW()
          WHERE user_id = $4`,
        [event.subscriptionId, event.externalId, currentPeriodEnd, attempt.user_id]
      );
      await client.query(
        `UPDATE checkout_attempts SET status = 'paid', updated_at = NOW() WHERE external_id = $1`,
        [event.externalId]
      );
    } else {
      if (attempt) {
        await client.query(
          'UPDATE checkout_attempts SET status = $1, updated_at = NOW() WHERE external_id = $2',
          [event.status, event.externalId]
        );
      }
      if (!subscription) {
        const byUser = await client.query('SELECT * FROM subscriptions WHERE user_id = $1 FOR UPDATE', [userId]);
        subscription = byUser.rows[0];
      }
      const eventMatchesCurrentPro = subscription?.plan === 'pro' &&
        ((attempt && subscription.last_checkout_external_id === attempt.external_id) ||
          (event.subscriptionId && subscription.provider_subscription_id === event.subscriptionId));
      if (eventMatchesCurrentPro && !(attempt?.status === 'paid' && event.status === 'past_due')) {
        await client.query(
          'UPDATE subscriptions SET status = $1, updated_at = NOW() WHERE user_id = $2',
          [event.status, subscription.user_id]
        );
      }
    }

    await client.query('UPDATE webhook_events SET processed_at = NOW() WHERE event_id = $1', [event.id]);
    return { ok: true };
  });
});

