const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const{createCharge,verifyWebhookSignature,normalizeWebhookEvent}=require('../vexapay');

const secret='webhook-test-secret';
const raw=Buffer.from('{"id":"evt_1","type":"payment.approved"}');

test('creates a charge using the configured server credentials and endpoint',async()=>{
 const previousFetch=global.fetch;
 let request;
 global.fetch=async(url,options)=>{request={url:String(url),options};return new Response(JSON.stringify({id:'charge_1',checkout_url:'https://pay.example/checkout/1'}),{status:201})};
 try{
  const payload={amount:60,currency:'BRL',external_id:'claquete-42-order'};
  const charge=await createCharge({baseUrl:'https://api.example',clientId:'client-id',clientSecret:'server-secret',payload});
  assert.equal(request.url,'https://api.example/api/v1/charges');
  assert.equal(request.options.headers.authorization,'Bearer server-secret');
  assert.equal(request.options.headers['x-client-id'],'client-id');
  assert.deepEqual(JSON.parse(request.options.body),payload);
  assert.deepEqual(charge,{id:'charge_1',url:'https://pay.example/checkout/1'});
 }finally{global.fetch=previousFetch}
});

test('validates a raw-body HMAC signature and rejects altered input',()=>{
 const signature=crypto.createHmac('sha256',secret).update(raw).digest('hex');
 assert.equal(verifyWebhookSignature(raw,signature,secret),true);
 assert.equal(verifyWebhookSignature(Buffer.from(raw.toString()+' '),signature,secret),false);
 assert.equal(verifyWebhookSignature(raw,'not-a-signature',secret),false);
 assert.equal(verifyWebhookSignature(raw,signature,''),false);
});

test('normalizes an approved Pro payment and its period end',()=>{
 const normalized=normalizeWebhookEvent({id:'evt_2',type:'payment.approved',data:{user_id:'42',subscription_id:'sub_1',amount_cents:6000,currency:'brl',current_period_end:2000000000}});
 assert.deepEqual(normalized,{id:'evt_2',type:'payment.approved',status:'active',userId:42,externalId:'',subscriptionId:'sub_1',amountCents:6000,currency:'BRL',currentPeriodEnd:new Date(2000000000*1000).toISOString()});
});

test('leaves unrecognized event types without a subscription transition',()=>{
 const normalized=normalizeWebhookEvent({id:'evt_3',type:'customer.updated',data:{}});
 assert.equal(normalized.status,null);
});

test('normalizes the provider charge amount and local external id',()=>{
 const normalized=normalizeWebhookEvent({id:'evt_4',type:'payment.approved',external_id:'claquete-42-order',data:{amount:60,currency:'BRL'}});
 assert.equal(normalized.userId,42);
 assert.equal(normalized.externalId,'claquete-42-order');
 assert.equal(normalized.amountCents,6000);
});

test('rejects non-object webhook bodies',()=>{
 assert.throws(()=>normalizeWebhookEvent([]),/Evento inválido/);
});

test('requires HTTPS for API and payment destinations',async()=>{
 await assert.rejects(createCharge({baseUrl:'http://api.example',clientId:'id',clientSecret:'secret',payload:{}}),/HTTPS/);
});
