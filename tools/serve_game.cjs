// Local preview of the browser game. Only serve the playable tree on loopback.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
const port = Number(process.argv[2] || 8321);
const home = 'http://127.0.0.1:'+port+'/';
function openGame(){
  if(process.platform==='win32' && process.argv.includes('--open')){
    require('node:child_process').execFile('rundll32.exe',['url.dll,FileProtocolHandler',home],{windowsHide:true},
      err=>{if(err)console.warn('Open '+home+' in your browser.')});
  }
}
const types = {
  html:'text/html; charset=utf-8', css:'text/css', js:'text/javascript', mjs:'text/javascript', json:'application/json',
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
}).on('error',async err=>{
  if(err.code==='EADDRINUSE' && process.argv.includes('--open')){
    try{
      const reply=await fetch(home+'assets_data/investigation/expedition/impala-1967/seat.js',
        {signal:AbortSignal.timeout(2500),redirect:'error'});
      if(reply.ok && (await reply.text()).includes('function createImpala('))return openGame();
    }catch{}
  }
  console.error('Cannot start local game',err.message);
  process.exitCode=1;
}).listen(port,'127.0.0.1',()=>{
  console.log('Game running at '+home+'  |  Keep this window open. Press Ctrl+C to stop.');
  openGame();
});
