const {accept}=require('./receiver.cjs'),crypto=require('crypto'),assert=require('assert/strict');
const secret=crypto.randomBytes(24).toString('hex');
const body=JSON.stringify({event:'payment.captured',payload:{payment:{entity:{id:'pay_Mock1234',order_id:'order_Mock1234',amount:50000,captured:true,currency:'INR',status:'captured'}}}});
const e={requestContext:{http:{method:'POST'}},rawPath:'/v1/webhooks/razorpay',body,headers:{'x-razorpay-event-id':'evt_test','x-razorpay-signature':crypto.createHmac('sha256',secret).update(body).digest('hex')}};
(async()=>{const queue=[],send=m=>queue.push(m);
for(const [diff,code] of [[{},200],[{body:Buffer.from(body).toString('base64'),isBase64Encoded:true},200],[{body:body+' '},400],[{headers:{}},400],[{rawPath:'/v1/wallet'},404]])assert.equal((await accept({...e,...diff},secret,send)).statusCode,code);
assert.equal(queue.length,2);assert.equal(queue[1].body,body);
assert.equal((await accept(e,secret,()=>{throw Error()})).statusCode,503);
console.log('6 receiver tests passed')})();
