// ELU-27: Only the founder's existing loopback OAuth origin is enabled.
// A hosted origin needs a separate verified release decision and allowlist edit.
const MAC_QA_ORIGIN = 'http://localhost:5173';
const SIMULATED_ORIGINS = new Set(['http://127.0.0.1:5174','http://127.0.0.1:5175']);
const SIMULATED_OAUTH_CLIENT = 'synthetic.apps.googleusercontent.com';

export function allowedGooglePilotOrigin(origin:string, clientId:string, development:boolean):boolean {
 if(clientId===SIMULATED_OAUTH_CLIENT) return development&&SIMULATED_ORIGINS.has(origin);
 return origin===MAC_QA_ORIGIN&&/^[0-9]{6,}-[A-Za-z0-9_-]{10,}\.apps\.googleusercontent\.com$/.test(clientId);
}

// The planning mock is not available on the founder OAuth origin or a built site.
export function allowedSheetsPlanRehearsal(origin:string, clientId:string, development:boolean):boolean {
 return development&&clientId===SIMULATED_OAUTH_CLIENT&&origin==='http://127.0.0.1:5175';
}

export function allowedLiveSyntheticPlanOrigin(origin:string,clientId:string,development:boolean):boolean {
 return development&&origin===MAC_QA_ORIGIN&&allowedGooglePilotOrigin(origin,clientId,development);
}

/** Keep the file chooser off the shared/private Sites build and production. */
export function allowMacPlanLinkOrigin(origin:string,clientId:string,development:boolean):boolean {
 return allowedLiveSyntheticPlanOrigin(origin,clientId,development);
}
