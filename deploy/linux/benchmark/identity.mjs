// Benchmark-only startup policy. Never changes existing image/source modes.
import os from 'node:os';
import {isMainThread} from 'node:worker_threads';
if(process.getuid()===0||os.userInfo().username!=='node')throw Error('Use the image non-root node identity');
// New output inherits the deployment group from setgid directories. Explicit
// mode-600 requests remain private; workers share the main process umask.
if(isMainThread)process.umask(0o007);
