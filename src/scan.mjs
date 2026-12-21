import {inspectBrowser} from './scanner/browser.mjs';
import {inspectHttp} from './scanner/http.mjs';
import {analyzeFolder} from './scanner/analyze.mjs';
import {githubInventory} from './integrations/github.mjs';
import {runAgents} from './agents/grok.mjs';
export async function scan({url,folder,repo,ai=false,authorized=false,httpOnly=false}){
 if(authorized!==true)throw Error('Confirm that this target is authorized.');
 if(typeof url!=='string'||url.length>2048)throw Error('Provide a valid URL');
 if(folder&&repo)throw Error('Choose a folder or a repository, not both.');
 const report=httpOnly?await inspectHttp(url):await inspectBrowser(url);
 if(folder)report.source=await analyzeFolder(folder);
 if(repo)report.source=await githubInventory(repo);
 if(ai)try{report.ai=await runAgents(report)}catch(e){report.ai={error:e.message}}
 return report;
}
