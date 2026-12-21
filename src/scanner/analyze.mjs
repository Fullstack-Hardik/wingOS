import {inventory} from './source.mjs';
import {readFile,lstat,realpath} from 'node:fs/promises';
import {resolve,relative,sep} from 'node:path';
export async function analyzeFolder(folder){
 const root=await realpath(resolve(folder)), data=await inventory(root), routes=[], packages=[], warnings=[];
 for(const file of data.files){
  const abs=resolve(root,file);
  try{
   const resolved=await realpath(abs);
   if(!resolved.startsWith(root+sep) || (await lstat(abs)).isSymbolicLink())continue;
   const info=await lstat(abs);if(info.size>256000)continue;
   if(file.endsWith('package.json')){
    const p=JSON.parse(await readFile(abs,'utf8'));
    for(const [name,version] of Object.entries({...p.dependencies,...p.devDependencies}))if(packages.length<300)packages.push({name,version,file});
   }else if(/\.(?:[cm]?[jt]sx?)$/.test(file)){
    const lines=(await readFile(abs,'utf8')).split('\n');
    for(let i=0;i<lines.length;i++){const line=lines[i];for(const m of line.matchAll(/\b(?:app|router)\.(get|post|put|patch|delete|options|head|all)\s*\(\s*(['"`])([\/][\w\-/:.*?]*)\2/g)){
     if(routes.length<250)routes.push({method:m[1].toUpperCase(),path:m[3],file,line:i+1,confidence:'candidate'});
    }}
   }
  }catch{warnings.push('Unable to inspect '+file)}
 }
 return {...data,mode:'local static heuristic analysis',routes,packages,warnings,limitations:['Express literal route candidates only; router mount prefixes, dynamic routes, comments and framework-specific routes may be missed or misidentified.','No files executed; source text is not included in report.']};
}
