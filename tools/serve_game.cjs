// Local preview of the browser game. Only serve the playable tree on loopback.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
const port = Number(process.argv[2] || 8321);
const types = {
  html:'text/html; charset=utf-8', css:'text/css', js:'text/javascript', json:'application/json',
  png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', svg:'image/svg+xml',
  glb:'model/gltf-binary', gltf:'model/gltf+json', ktx2:'image/ktx2', wasm:'application/wasm',
  wav:'audio/wav', ogg:'audio/ogg', mp3:'audio/mpeg', woff2:'font/woff2', mp4:'video/mp4'
};
http.createServer((req,res)=>{
  function fail(code){res.writeHead(code);res.end();}
  if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host))return fail(403);
  if(req.method!=='GET'&&req.method!=='HEAD')return fail(405);
  let name,file;
  try{
    name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1)||'index.html';
    if(!/^(index\.html|Meshy_Wraith_Animated\.glb|assets_data\/.+)$/.test(name)||
      /[\\:\x00]/.test(name)||name.split('/').some(p=>p.startsWith('.')))return fail(404);
    file=fs.realpathSync(path.join(root,name));
    if(path.relative(root,file).split(path.sep).join('/')!==name)return fail(404);
  }catch{return fail(404);}
  fs.stat(file,(err,stat)=>{
    if(err||!stat.isFile())return fail(404);
    res.writeHead(200,{'Content-Type':types[path.extname(file).slice(1).toLowerCase()]||'application/octet-stream',
      'Content-Length':stat.size,'Cache-Control':'no-cache'});
    if(req.method==='HEAD')return res.end();
    const stream=fs.createReadStream(file);
    stream.on('error',()=>res.destroy()).pipe(res);
    res.on('close',()=>stream.destroy());
  });
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/'));
