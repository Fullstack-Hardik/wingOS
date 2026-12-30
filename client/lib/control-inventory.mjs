const guide = name => "https://cheatsheetseries.owasp.org/cheatsheets/"+name+"_Cheat_Sheet.html";
const controls = [
  ["HTTP policy",["helmet","cors","express-rate-limit"],/^(helmet|cors|rateLimit)$/i,"Compare HTTP header checks with the deployment policy.", "https://expressjs.com/en/security/"],
  ["Request validation",["zod","joi","express-validator","ajv"],/^(validate|validateRequest|validationResult)$/i,"Test valid and invalid fixture inputs against the expected schema.",guide("Input_Validation")],
  ["Access control",["better-auth","passport","express-session"],/^(requireAuth|auth|authenticate|authorize|session|passport\.initialize)$/i,"Verify expected allow and deny cases in role-based integration tests.",guide("Authorization")],
  ["Credentials",["@aws-sdk/client-secrets-manager","@azure/keyvault-secrets"],/^$/,"Review secret storage and rotation with the project owner. Credential exposure is unverified.",guide("Secrets_Management")],
  ["Logging",["pino","winston","morgan","pino-http"],/^(morgan|logger|pinoHttp)$/i,"Use synthetic events to verify redaction and retention. Never send raw credentials.",guide("Logging")]
];

export function controlInventory(code={}) {
  const packages=Array.isArray(code.packages)?code.packages:[];
  const middleware=Array.isArray(code.middleware)?code.middleware:[];
  return {
    files:code.files || 0, partial:!!code.truncated, revision:code.commit?.slice(0,12),
    routes:code.routes?.length || 0, middleware:middleware.length,
    verification:"Runtime enforcement, credential exposure and route coverage unverified",
    factors:controls.map(([name,names,match,check,reference])=>({
      name,check,reference,
      declared:[...new Set(packages.filter(p=>names.includes(p.name)).map(p=>p.name))],
      registrations:middleware.filter(m=>m.name && match.test(m.name) && m.file && Number.isInteger(m.line))
        .slice(0,4).map(({name,file,line})=>({name,file,line}))
    }))
  };
}
