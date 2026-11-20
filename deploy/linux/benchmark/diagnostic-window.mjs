// A single measurement window per fresh app; no control of gameplay/scheduling.
export function diagnosticEndpoint(path,diagnostic,reset,read,state=()=>null){
 if(!path.startsWith('/diagnostics/'))return null;
 if(!diagnostic)throw Error('Diagnostics disabled');
 if(path==='/diagnostics/start'){if(diagnostic.started)throw Error('Diagnostic window already used');reset();diagnostic.stateAtStart=state();return {window:diagnostic.start()};}
 if(path==='/diagnostics/stop'){const result=diagnostic.stop();result.stateAtStart=diagnostic.stateAtStart;result.stateAtEnd=state();result.sourceTransforms=(globalThis.__benchTransformManifest||[]).map(r=>({...r,file:new URL(r.file).pathname}));return {diagnostics:result,legacy:read()};}
 throw Error('Unknown diagnostic operation');
}
export async function startDiagnosticWindow(base){const response=await fetch(base+'/diagnostics/start');if(!response.ok)throw Error('Diagnostic start failed');const value=await response.json();if(value.window?.format!==1||value.window.id!==1)throw Error('Invalid diagnostic window');return value.window;}
export async function stopDiagnosticWindow(base){const response=await fetch(base+'/diagnostics/stop');if(!response.ok)throw Error('Diagnostic stop failed');const value=await response.json();if(value.diagnostics?.format!==1||value.diagnostics.id!==1||!value.diagnostics.window?.endNs||!value.legacy)throw Error('Invalid diagnostic results');return value;}
