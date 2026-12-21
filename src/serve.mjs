import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {scan} from './scan.mjs';
try{process.loadEnvFile()}catch(e){if(e.code!=='ENOENT')throw e}
const files={'/':'index.html','/index.html':'index.html','/style.css':'style.css','/shader.js':'shader.js','/logo.svg':'logo.svg','/studio':'studio.html','/studio.js':'studio.js','/studio.css':'studio.css'};
const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',svg:'image/svg+xml'};
const port=Number(process.env.PORT||4173),origin='http://127.0.0.1:'+port;let busy=false;
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))};
createServer(async(req,res)=>{if(req.headers.host!=='127.0.0.1:'+port)return json(res,403,{error:'Use the local address '+origin});
const path=new URL(req.url,origin).pathname;
if(path==='/api/scan'){
 if(req.method!=='POST'||req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))return json(res,403,{error:'Local same-origin POST only'});
 if(busy)return json(res,409,{error:'Scan in progress'});
 busy=true;try{let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>12000)throw Error('Request too large')}const body=JSON.parse(raw);if(body.folder)throw Error('Folder scans must use the local CLI to explicitly select filesystem paths');const result=await scan({url:body.url,repo:body.repo||undefined,authorized:body.authorized,ai:body.ai===true,httpOnly:body.httpOnly===true});json(res,200,result)}catch(e){json(res,400,{error:e.message})}finally{busy=false}return;
}
if(req.method!=='GET')return json(res,405,{error:'GET only'});
const file=files[path];if(!file){res.writeHead(404);return res.end('Not found')}try{const body=await readFile(new URL('../public/'+file,import.meta.url));res.writeHead(200,{'Content-Type':types[file.split('.').at(-1)],'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(body)}catch{res.writeHead(500);res.end('Unavailable')}}).listen(port,'127.0.0.1',()=>console.log('Winx OS: '+origin+' | Studio: '+origin+'/studio'));
