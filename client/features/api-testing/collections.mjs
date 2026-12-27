// Portable, non-executable request templates. Do not export credentials or bodies.
export function exportTemplates(items) {
  return {
    info:{name:"WingOS requests",schema:"https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
    item:items.map(({name,method,url})=>({
      name,request:{method,url:url.split(/[?#]/)[0]}
    }))
  };
}

export function importTemplates(data) {
  if (!Array.isArray(data?.item)) throw Error("Choose a Postman collection JSON file.");
  const items=[];
  function collect(list,depth){
    if(depth>10)throw Error("Collection folders are nested too deeply.");
    for(const item of list){
      if(items.length>=40)break;
      if(Array.isArray(item?.item)){collect(item.item,depth+1);continue}
      const req=item?.request;
      const method=String(req?.method||"GET").toUpperCase();
      const url=typeof req==="string"?req:req?.url?.raw??req?.url;
      if(!/^(GET|PUT|POST|PATCH|OPTIONS|HEAD|DELETE)$/.test(method)||typeof url!=="string"||url.length>2048||url.includes("@"))continue;
      const path=url.split(/[?#]/)[0];
      if(!path || !/^(https?:\/\/|\{\{|\/)/i.test(path))continue;
      items.push({id:crypto.randomUUID(),name:String(item.name||method).slice(0,80),method,url:path,params:[],headers:[],bodyType:"raw",bodyText:""});
    }
  }
  collect(data.item,0);
  if(!items.length)throw Error("No supported HTTP request templates found.");
  return items;
}
