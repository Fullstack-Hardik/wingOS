import {parseArgs} from 'node:util';import {scan} from './scan.mjs';
try{process.loadEnvFile()}catch(e){if(e.code!=='ENOENT')throw e}
try{const {values:v}=parseArgs({options:{url:{type:'string'},folder:{type:'string'},repo:{type:'string'},ai:{type:'boolean'},authorized:{type:'boolean'},'http-only':{type:'boolean'},help:{type:'boolean'}}});
if(v.help||!v.url){console.log('npm run scan -- --url http://localhost:3000 --authorized [--folder ./project | --repo owner/repo] [--http-only] [--ai]');process.exit(0)}
console.log(JSON.stringify(await scan({...v,httpOnly:v['http-only']}),null,2));}catch(e){console.error(e.message);process.exitCode=1}
