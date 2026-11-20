// Local tests only: no server/DB, no production bootstrap or runtime settings.
import {registerHooks} from 'node:module';
import {Diagnostics} from './diagnostic-core.mjs';
import {diagnosticTargets,diagnosticTransform} from './diagnostic-transforms.mjs';
globalThis.__benchDiag=new Diagnostics();globalThis.__benchDiag.start();
registerHooks({load(url,context,next){const result=next(url,context);if(!diagnosticTargets.some(p=>url.endsWith(p)))return result;return {...result,source:diagnosticTransform(url,String(result.source))};}});
