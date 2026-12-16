'use strict';
const http=require('node:http');
const crypto=require('node:crypto');
const {accept}=require('./receiver.cjs');
const pin=require('node:fs').readFileSync(__dirname+'/pin.txt','utf8').trim();
let waiting, signingKey;
const pending=new Map();
function dispatch(event){
  return new Promise((resolve,reject)=>{
    if(!waiting || pending.size>=10) return reject();
    const id=crypto.randomUUID();
    const timeout=setTimeout(()=>{pending.delete(id);reject()},3500);
    pending.set(id,ok=>{clearTimeout(timeout);pending.delete(id);ok?resolve():reject()});
    waiting(200,JSON.stringify({id,...event}));
  });
}
const server=http.createServer(async(req,res)=>{
  const reply=(code,body='')=>{
    res.writeHead(code,{'cache-control':'no-store','content-type':'application/json'});
    res.end(body);
  };
  try {
    const path=req.url;
    if(path==='/health' && req.method==='GET')return reply(200,'{"ok":true}');
    if(req.method!=='POST')return reply(404);
    if(path==='/poll'||path.startsWith('/ack/')){
      const token=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9+/]{43}=)$/)?.[1];
      if(!token||crypto.createHash('sha256').update(token).digest('hex')!==pin)return reply(403);
      if(path.startsWith('/ack/')){
        const done=pending.get(path.slice(5));
        if(!done)return reply(404);
        done(req.headers['x-result']==='ok');
        return reply(204);
      }
      if(waiting)return reply(409);
      signingKey=crypto.createHmac('sha256',token).update('wallet-staging-hook-v1').digest('hex').slice(0,48);
      const timeout=setTimeout(()=>finish(204),18000);
      function clear(){clearTimeout(timeout);if(waiting===finish)waiting=null}
      function finish(code,body){clear();reply(code,body)}
      waiting=finish;
      res.on('close',clear);
      return;
    }
    if(path!=='/v1/webhooks/razorpay')return reply(404);
    let size=0,chunks=[];
    for await(const chunk of req){
      size+=chunk.length;
      if(size>96000)return reply(413);
      chunks.push(chunk);
    }
    const result=await accept({rawPath:path,requestContext:{http:{method:'POST'}},headers:req.headers,
      body:Buffer.concat(chunks).toString('base64'),isBase64Encoded:true},signingKey,dispatch);
    console.log('webhook response',result.statusCode);
    reply(result.statusCode);
  }catch{if(!res.headersSent)reply(503)}
});
server.listen(Number(process.env.PORT||10000),'0.0.0.0');

