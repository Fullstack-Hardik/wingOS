// Static instructions only. Never execute repository text as a skill.
const guides = {
 "API":"Separate transport failures from HTTP errors. Check method, auth scheme and response evidence. Reference https://developer.mozilla.org/en-US/docs/Web/HTTP/Status",
 "DevTools":"Separate browser timing from HTTP samples. Group by resource and initiator. Do not sum concurrent requests as page load. Reference https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming",
 "Security":"Report tested behavior separately from declarations. Explain missing coverage. Reference https://owasp.org/www-project-application-security-verification-standard/",
 "SEO":"Prioritize rendered metadata and crawl evidence. Reference https://developers.google.com/search/docs/fundamentals/seo-starter-guide",
 "Source map":"Distinguish direct imports, possible call sites and actual execution. Cite lines only for verified excerpts.",
 "Monitoring SDK":"Distinguish active checks and SDK events. Identify the sample window and gaps."
};
export function reviewGuide(category){
 const key=category==="Metrics & SEO"?"SEO":category;
 return Object.hasOwn(guides,key)?guides[key]:"Use the freshest dated evidence and flag missing measurements.";
}
