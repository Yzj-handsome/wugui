import { createServer } from 'node:http';
import { createService } from './service.mjs';
import { store } from './store.mjs';
const call=createService(store);
const origins=new Set([
  'https://zhixun-qinghe-env-d0gzjtmlc3ed3d7bc.webapps.tcloudbase.com',
  'https://qinghe-env-d0gzjtmlc3ed3d7bc-1511310047.tcloudbaseapp.com'
]);
createServer(async (req,res)=>{
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Vary','Origin');
  const send=(status,value)=>res.writeHead(status).end(JSON.stringify(value));
  if (req.headers.origin) {
    if (!origins.has(req.headers.origin)) return send(403,{detail:'请从智寻页面访问。'});
    // The Tencent gateway supplies CORS response headers for the allowed origin.
  }
  if (req.method==='OPTIONS') return res.writeHead(204).end();
  if (req.method==='GET') return send(200,{service:'zhixun',version:1});
  if (req.method!=='POST') return send(405,{detail:'请求方式无效。'});
  try {
    let size=0; const chunks=[];
    for await (const chunk of req) {
      size+=chunk.length;
      if (size>900000) return send(413,{detail:'请减少图片大小或数量。'});
      chunks.push(chunk);
    }
    const input=JSON.parse(Buffer.concat(chunks).toString());
    if (!input || typeof input!=='object') return send(400,{detail:'请求格式无效。'});
    const result=await call(input,req.headers['x-zhixun-session']);
    send(200,result);
  } catch(error) {
    if (error.status) return send(error.status,{detail:error.message});
    if (error instanceof SyntaxError) return send(400,{detail:'请求格式无效。'});
    console.error('zhixun request failure',error.message);
    send(503,{detail:'云端服务暂不可用，请稍后重试。'});
  }
}).listen(9000,'0.0.0.0');
