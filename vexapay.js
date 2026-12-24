const crypto=require('node:crypto');

// Keep endpoint, auth headers, and response mapping in this adapter for easy alignment with provider docs.
async function createCharge({baseUrl,clientId,clientSecret,payload}){
 let base;
 try{base=new URL(baseUrl)}catch{throw Error('URL base da Vexa Pay inválida.')}
 if(base.protocol!=='https:'||base.username||base.password)throw Error('A URL base da Vexa Pay precisa usar HTTPS.');
 const root=base.href.endsWith('/')?base.href:base.href+'/';
 let response;
 try{response=await fetch(new URL('api/v1/charges',root),{method:'POST',headers:{authorization:`Bearer ${clientSecret}`,'x-client-id':clientId,'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)})}
 catch{throw Error('Não foi possível conectar à API da Vexa Pay.')}
 const text=await response.text();
 let result;
 try{result=JSON.parse(text)}catch{result=null}
 if(!response.ok)throw Error(`A Vexa Pay recusou a cobrança (HTTP ${response.status}).`);
 if(!result||typeof result!=='object')throw Error('A resposta da Vexa Pay não contém JSON válido.');
 const data=result.data&&typeof result.data==='object'?result.data:result;
 const paymentUrl=data.checkout_url||data.payment_url||data.url;
 if(typeof paymentUrl!=='string')throw Error('A resposta da Vexa Pay não contém checkout_url, payment_url ou url.');
 let link;
 try{link=new URL(paymentUrl)}catch{throw Error('A Vexa Pay retornou um link de pagamento inválido.')}
 if(link.protocol!=='https:')throw Error('O link de pagamento retornado pela Vexa Pay precisa usar HTTPS.');
 return{id:String(data.id||data.charge_id||''),url:link.href};
}

function verifyWebhookSignature(raw,signature,secret){
 // The current webhook contract is HMAC-SHA256 over the exact raw request body.
 if(!secret||!signature)return false;
 const value=String(signature).trim().replace(/^sha256=/i,'');
 if(!/^[a-f\d]{64}$/i.test(value))return false;
 const actual=Buffer.from(value,'hex'),expected=crypto.createHmac('sha256',secret).update(raw).digest();
 return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);
}

function normalizeWebhookEvent(event){
 if(!event||typeof event!=='object'||Array.isArray(event))throw Error('Evento inválido');
 const data=event.data&&typeof event.data==='object'?event.data:{};
 const type=String(event.type||'');
 const status={
  'payment.approved':'active',
  'payment.succeeded':'active',
  'payment.failed':'past_due',
  'subscription.canceled':'canceled',
  'subscription.cancelled':'canceled',
  'subscription.expired':'expired'
 }[type]||null;
 let periodEnd=data.current_period_end||data.period_end||null;
 if(typeof periodEnd==='number')periodEnd=new Date(periodEnd<1e12?periodEnd*1000:periodEnd).toISOString();
 else if(periodEnd){const date=new Date(periodEnd);periodEnd=Number.isNaN(date.getTime())?null:date.toISOString()}
 const externalId=String(data.external_id||event.external_id||'');
 const amount=data.amount_cents!==undefined?Number(data.amount_cents):data.amount!==undefined?Math.round(Number(data.amount)*100):null;
 return{
  id:String(event.id||event.event_id||''),
  type,
  status,
  userId:Number(data.user_id||data.metadata?.user_id||/^claquete-(\d+)-/.exec(externalId)?.[1])||null,
  externalId,
  subscriptionId:String(data.subscription_id||'')||null,
  amountCents:Number.isFinite(amount)?amount:null,
  currency:String(data.currency||'').toUpperCase(),
  currentPeriodEnd:periodEnd
 };
}

module.exports={createCharge,verifyWebhookSignature,normalizeWebhookEvent};
