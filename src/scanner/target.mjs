export function targetUrl(input){const u=new URL(input);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw new Error('Use an HTTP(S) URL without credentials');return u;}
export function safeUrl(input){try{const u=new URL(input);return u.origin+u.pathname.replace(/\/[A-Za-z0-9_-]{24,}(?=\/|$)/g,'/[redacted]')}catch{return '[invalid URL]'}}
export function redact(s){return String(s).replace(/https?:\/\/[^\s)]+/g,v=>safeUrl(v)).replace(/\b(?:Bearer\s+\S+|(?:api[_-]?key|password|token|secret)\s*[:=]\s*[^\s,;]+)/gi,'[redacted]').slice(0,500)}
