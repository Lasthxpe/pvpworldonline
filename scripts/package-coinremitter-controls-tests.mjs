import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'..');
const destination=path.resolve(root,'..','linux-controls-tests-'+randomUUID());
const names=['private-files.js','operational-policy.js','stop-latch.js','multi-asset.js','wallet-profile.js','invoice.js','values.js','operational-controls.test.js','private-files-linux.test.js'];
await fs.mkdir(path.join(destination,'backend','coinremitter'),{recursive:true});
const files=[];
for(const name of names){const relative='backend/coinremitter/'+name;await fs.copyFile(path.join(root,relative),path.join(destination,relative));files.push(relative);}
for(const relative of ['backend/coinremitter/deployment-wiring.test.js','deploy/linux/common.sh','deploy/linux/deploy.sh','deploy/linux/preflight.sh','deploy/linux/coinremitter.compose.yaml','deploy/linux/payment-preflight.mjs','deploy/linux/payment-start-permission.mjs']){
 await fs.mkdir(path.dirname(path.join(destination,relative)),{recursive:true});await fs.copyFile(path.join(root,relative),path.join(destination,relative));files.push(relative);
}
await fs.writeFile(path.join(destination,'package.json'),'{"private":true,"type":"module"}\n');files.push('package.json');
await fs.writeFile(path.join(destination,'run.sh'),'#!/usr/bin/env bash\nset -euo pipefail\ncd -- "$(dirname -- "$0")"\ncase "$(pwd -P)" in /srv/pvpworld|/srv/pvpworld/*) exit 1;; esac\nsha256sum --strict --check SHA256SUMS\nnode_runtime="${1:-node}"\n"$node_runtime" -e \'if (process.platform !== "linux" || !process.versions.node.startsWith("24.")) process.exit(1)\'\n"$node_runtime" --test backend/coinremitter/operational-controls.test.js backend/coinremitter/private-files-linux.test.js backend/coinremitter/deployment-wiring.test.js\n');files.push('run.sh');
const hashes=[];
for(const name of files){const bytes=await fs.readFile(path.join(destination,name));hashes.push(createHash('sha256').update(bytes).digest('hex')+'  '+name);}
await fs.writeFile(path.join(destination,'SHA256SUMS'),hashes.join('\n')+'\n');
await fs.writeFile(path.join(destination,'README.txt'),'Synthetic standalone Linux filesystem tests. Requires existing Node.js 24, sha256sum and bash. No npm install, credentials, PostgreSQL, Docker, application server, provider HTTP or production files are used. Extract into a NEW scratch directory outside /srv/pvpworld and application repositories. Run bash run.sh. No production deployment commands are included. Synthetic /tmp/pvp-payment-permissions-* results are retained. Failure means STOP; do not install packages or change permissions on production to force a pass.\n');
console.log(JSON.stringify({destination,sourceFiles:names.length+7,dependencies:0,providerCalls:0,productionAccess:false}));
