import { notFound } from "next/navigation";
import { Brand, Backdrop } from "../../components/Brand";

const pages = {
  about: ["About WingOS", "WingOS helps developers follow a request from a website to the code that might handle it.",
    ["Start with one failure", "If a page loads but a form fails, inspect the request method, path and response status. Compare them with the handlers in your project before changing code."],
    ["What a match means", "A matching route is a lead. Middleware, dynamic routing and deployment settings can change which handler runs. Confirm the result with a request against your own test environment."]],
  guide: ["Your first project", "Sign in with Google or GitHub. On your first visit WingOS creates your workspace.",
    ["01  Connect an app", "Enter an HTTPS address and select Analyze. For public code, choose Import repo and connect GitHub or paste owner/repository. Import folder reads local files in this tab. Edit the project later to connect both. GitHub sign-in does not grant private repository access."],
    ["02  Test a route", "In Source Code, choose Prepare beside a route. Replace path parameters with test values. Review the URL, headers and body before selecting Send. Start with GET. Use a test environment for POST or DELETE."],
    ["03  Inspect a failure", "Open Network and import a sanitized HAR file. For a local app, open Console and follow the bridge instructions. A hosted server cannot reach your localhost. Browser Direct requires the target app to allow your origin."],
    ["04  Check a fix", "Match the failed path to a possible handler. Ask Wing AI for a next step, repeat the same request and compare the response. Save a snapshot if you need a record."]],
  privacy: ["Privacy and project data", "You choose which projects to connect and what evidence to import.",
    ["Accounts and sessions", "WingOS uses your provider profile, email and an HTTP-only session cookie. Sign out from Projects on shared devices. Browser tool history is stored locally."],
    ["Requests and code", "Server Proxy sends your request through WingOS. Browser Direct sends it from your browser. Public repository analysis reads up to 18 eligible JavaScript or TypeScript files. Folder analysis runs in the browser."],
    ["Reports and AI", "Snapshots can include paths, route findings, console messages and AI questions and answers. Remove credentials and personal data before importing logs. Wing AI sends your question and diagnostic summaries to Groq. Delete a project to remove its saved snapshots."]],
  references: ["Developer references", "Use these guides to interpret the evidence in your workspace.",
    ["HTTP status codes", "Check what a response code means before tracing a failure.", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status"],
    ["Chrome DevTools Network", "Record requests, inspect timing and export a sanitized HAR file.", "https://developer.chrome.com/docs/devtools/network/reference/"],
    ["Cross-origin requests", "Understand why a browser can block a response that works on the server.", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS"]],
  contact: ["Contact the project", "Report a reproducible issue or request a feature through the WingOS GitHub repository.",
    ["Report a bug", "Include the page, browser, steps, expected result and actual status code. Remove cookies, tokens, email addresses and private URLs. GitHub issues are public.", "https://github.com/Fullstack-Hardik/wingOS/issues"],
    ["Suggest a feature", "Describe the debugging task, what you tried and the result you need. Use a small example with invented data.", "https://github.com/Fullstack-Hardik/wingOS"]]
};
export async function generateMetadata({params}) {
  return {title: (pages[(await params).info]?.[0] || "Page unavailable") + " · WingOS"};
}
export default async function Info({params}) {
  const key = (await params).info;
  if (!Object.hasOwn(pages, key)) notFound();
  const [title, intro, ...sections] = pages[key];
  return <main className="landing">
    <Backdrop />
    <header className="nav"><Brand /><a className="btn small" href="/workspace">Open projects →</a></header>
    <section className="block twocol">
      <div><div className="label">WingOS</div><h1 style={{fontSize:"clamp(34px,5vw,64px)",lineHeight:1.1,margin:"18px 0"}}>{title}</h1><p>{intro}</p></div>
      <div className="flow">{sections.map(([heading,body,url])=><article key={heading} className="surface pad">
        <h2 style={{fontSize:21,letterSpacing:"-.03em",marginBottom:10}}>{heading}</h2>
        <p>{body}</p>{url && <a className="textLink" href={url} target="_blank" rel="noopener noreferrer">Open {new URL(url).hostname} ↗</a>}
      </article>)}</div>
    </section>
    <footer><Brand />{Object.keys(pages).map(k=><a key={k} href={"/"+k}>{k[0].toUpperCase()+k.slice(1)}</a>)}</footer>
  </main>;
}
