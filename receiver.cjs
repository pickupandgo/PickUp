'use strict';
const {createHmac,timingSafeEqual}=require('node:crypto');
const reply=statusCode=>({statusCode,headers:{'cache-control':'no-store'},body:''});
exports.accept=async(event,secret,send)=>{
  const method=event.requestContext?.http?.method;
  if(method==='GET' && event.rawPath==='/health') return reply(200);
  if(method!=='POST'||event.rawPath!=='/v1/webhooks/razorpay') return reply(404);
  if(!secret||secret.length<32) return reply(503);
  if(!event.body||event.body.length>128*1024) return reply(400);
  const sig=event.headers?.['x-razorpay-signature'];
  const id=event.headers?.['x-razorpay-event-id'];
  if(!/^[a-f0-9]{64}$/.test(sig||'')||!id||id.length>150)return reply(400);
  const raw=Buffer.from(event.body,event.isBase64Encoded?'base64':'utf8');
  if(!timingSafeEqual(createHmac('sha256',secret).update(raw).digest(),Buffer.from(sig,'hex')))return reply(400);
  let data;
  try{data=JSON.parse(raw.toString())}catch{return reply(400)}
  if(data?.event!=='payment.captured')return reply(204);
  const p=data.payload?.payment?.entity;
  if(!p?.captured||p.status!=='captured'||p.currency!=='INR'||!Number.isSafeInteger(p.amount)||p.amount<1||!/^order_[a-zA-Z0-9]+$/.test(p.order_id)||!/^pay_[a-zA-Z0-9]+$/.test(p.id))return reply(400);
  try{await send({body:raw.toString(),eventId:id,signature:sig});return reply(200)}
  catch{return reply(503)}
};

