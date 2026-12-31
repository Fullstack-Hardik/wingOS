import {parser} from "@lezer/javascript";
const syntax=parser.configure({dialect:"ts jsx"});
export function indexModule(path,text){
  const functions=[],imports=[],exports=[],calls=new Set(),env=new Set();
  const slice=n=>text.slice(n.from,n.to);
  let partial=false;
  syntax.parse(text).iterate({enter(ref){
    if(ref.type.isError)partial=true;
    const node=ref.node;
    if(ref.name==="ImportDeclaration"){
      const file=node.getChild("String");
      if(file&&imports.length<80)imports.push(slice(file).slice(1,-1).split(/[?#]/)[0]);
    }
    if(ref.name==="ExportDeclaration"){
      const name=node.firstChild?.nextSibling?.getChild("VariableDefinition");
      if(name)exports.push(slice(name));
    }
    if(["FunctionDeclaration","MethodDeclaration","ArrowFunction","FunctionExpression"].includes(ref.name)){
      const name=node.getChild("VariableDefinition")||node.getChild("PropertyDefinition")||node.parent?.getChild("VariableDefinition");
      if(name&&functions.length<100)functions.push({name:slice(name),line:text.slice(0,name.from).split("\n").length});
    }
    if(ref.name==="CallExpression"&&calls.size<100&&node.firstChild?.name==="VariableName")calls.add(slice(node.firstChild));
    if(ref.name==="MemberExpression"&&env.size<60){
      const key=text.slice(ref.from,Math.min(ref.to,ref.from+130)).match(/^(?:process\.env|import\.meta\.env)\.([\w$]+)$/)?.[1];
      if(key)env.add(key);
    }
  }});
  return {path,functions,imports,exports,calls:[...calls],env:[...env],partial};
}
export function linksFor(modules){
  const paths=new Set(modules.map(m=>m.path)),edges=[];
  for(const m of modules)for(const spec of new Set(m.imports)){
    if(!spec.startsWith("."))continue;
    const parts=m.path.split("/").slice(0,-1);
    for(const p of spec.split("/"))if(p==="..")parts.pop();else if(p!==".")parts.push(p);
    const base=parts.join("/");
    const target=["",".js",".jsx",".ts",".tsx",".mjs",".cjs","/index.js","/index.ts","/index.jsx","/index.tsx"].map(ext=>base+ext).find(path=>paths.has(path));
    if(target)edges.push([m.path,target]);
  }
  return edges;
}
