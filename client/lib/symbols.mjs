import {parser} from "@lezer/javascript";
const syntax=parser.configure({dialect:"ts jsx"});
export function indexModule(path,text){
  const bindings=[],sites=[],functions=[],imports=[],exports=[],calls=new Set(),env=new Set();
  const slice=n=>text.slice(n.from,n.to);
  const lines=[0];
  for(let i=0;i<text.length;i++)if(text[i]==="\n")lines.push(i+1);
  function lineAt(offset){
    let lo=0,hi=lines.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(lines[mid]<=offset)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  let partial=false;
  syntax.parse(text).iterate({enter(ref){
    if(ref.type.isError)partial=true;
    const node=ref.node;
    if(ref.name==="ImportDeclaration"){
      const file=node.getChild("String");
      if(!file||imports.length>=80)return;
      const spec=slice(file).slice(1,-1).split(/[?#]/)[0];
      imports.push(spec);
      if(!spec.startsWith("."))return;
      const bind=(local,name)=>{
        if(bindings.length<120)bindings.push({local:slice(local),name,spec});
      };
      const direct=node.getChild("VariableDefinition");
      if(direct)bind(direct,node.getChild("Star")?"*":"default");
      for(const local of node.getChild("ImportGroup")?.getChildren("VariableDefinition")||[]){
        bind(local,local.prevSibling?.name==="as"?slice(local.prevSibling.prevSibling):slice(local));
      }
    }
    if(ref.name==="ExportDeclaration"){
      if(node.getChild("default"))exports.push("default");
      else {
        const declaration=node.getChild("FunctionDeclaration")||node.getChild("VariableDeclaration")||node.getChild("ClassDeclaration");
        for(const n of declaration?.getChildren("VariableDefinition")||[])exports.push(slice(n));
        for(const n of node.getChild("ExportGroup")?.getChildren("VariableName")||[]){
          if(n.nextSibling?.name!=="as")exports.push(slice(n));
        }
      }
    }
    if(["FunctionDeclaration","MethodDeclaration","ArrowFunction","FunctionExpression"].includes(ref.name)){
      const name=node.getChild("VariableDefinition")||node.getChild("PropertyDefinition")||node.parent?.getChild("VariableDefinition");
      if(name&&functions.length<100)functions.push({name:slice(name),line:lineAt(name.from)});
    }
    if(ref.name==="CallExpression"&&node.firstChild&&sites.length<200){
      const callee=slice(node.firstChild);
      if(/^[\w$]+(?:\.[\w$]+)?$/.test(callee)){
        if(calls.size<100)calls.add(callee);
        sites.push({callee,line:lineAt(ref.from)});
      }
    }
    if(ref.name==="MemberExpression"&&env.size<60){
      const key=text.slice(ref.from,Math.min(ref.to,ref.from+130)).match(/^(?:process\.env|import\.meta\.env)\.([\w$]+)$/)?.[1];
      if(key)env.add(key);
    }
  }});
  return {path,functions,imports,exports,bindings,sites:sites.filter(s=>bindings.some(b=>b.local===s.callee.split(".")[0])),calls:[...calls],env:[...env],partial};
}
function resolvedImports(modules){
  const paths=new Set(modules.map(m=>m.path)),edges=[];
  for(const m of modules)for(const spec of new Set(m.imports||[])){
    if(!spec.startsWith("."))continue;
    const parts=m.path.split("/").slice(0,-1);
    for(const p of spec.split("/"))if(p===".."){if(!parts.length){parts.push("..");break}parts.pop()}else if(p!=="."&&p)parts.push(p);
    const base=parts.join("/");
    const target=["",".js",".jsx",".ts",".tsx",".mjs",".cjs","/index.js","/index.ts","/index.jsx","/index.tsx"].map(ext=>base+ext).find(path=>paths.has(path));
    if(target)edges.push([m.path,target,spec]);
  }
  return edges;
}

export function linksFor(modules){
  return resolvedImports(modules).map(([from,to])=>[from,to]);
}

// Static candidates only. Scope shadowing and dynamic dispatch require runtime evidence.
export function callLinks(modules){
  const targets=new Map(resolvedImports(modules).map(([a,b,s])=>[a+"\0"+s,b]));
  const byPath=new Map(modules.map(m=>[m.path,m]));
  const links=[];
  for(const m of modules){
    const bindings=new Map((m.bindings||[]).map(b=>[b.local,b]));
    for(const {callee,line} of m.sites||[]){
      const [local,member]=callee.split(".");
      const binding=bindings.get(local);
      if(!binding || (binding.name==="*")!==Boolean(member))continue;
      const target=targets.get(m.path+"\0"+binding.spec);
      const name=member||binding.name;
      if(!byPath.get(target)?.exports?.includes(name))continue;
      links.push({from:m.path,target,name,callee,line});
    }
  }
  return links;
}
