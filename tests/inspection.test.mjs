import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scan} from '../src/scan.mjs';
import {analyzeFolder} from '../src/scanner/analyze.mjs';
test('HTTP mode returns actual status and metadata',async()=>{
 const s=createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':"default-src 'self'"});res.end('<title>Fixture</title><h1>Test</h1>')});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 try{const result=await scan({url:'http://127.0.0.1:'+s.address().port,authorized:true,httpOnly:true});assert.equal(result.status,200);assert.equal(result.metadata.title,'Fixture');assert.equal(result.headers.contentSecurityPolicy,true);assert.equal(result.network[0].method,'GET')}finally{await new Promise(r=>s.close(r))}
});
test('authorization required before fetching',async()=>{await assert.rejects(scan({url:'http://127.0.0.1:1',httpOnly:true}),/Confirm/)});
test('folder analyzer detects candidate route and dependency without reading env',async()=>{const f=await mkdtemp(join(tmpdir(),'winx-'));try{await writeFile(join(f,'app.js'),"router.get('/users/:id', controller);\napp.post('/users', create);");await writeFile(join(f,'package.json'),JSON.stringify({dependencies:{express:'^5.0.0'}}));await writeFile(join(f,'.env'),'secret=do-not-read');const r=await analyzeFolder(f);assert.equal(r.routes.length,2);assert.equal(r.routes[0].method,'GET');assert.equal(r.packages[0].name,'express');assert.ok(!r.files.includes('.env'))}finally{await rm(f,{recursive:true,force:true})}});
