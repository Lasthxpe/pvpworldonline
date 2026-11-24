import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {Pool} from 'pg';

// No caller-supplied database URL or production .env is accepted.
const moduleFile = process.argv[2];
if (!moduleFile || !path.isAbsolute(moduleFile)) throw Error('Absolute PostgreSQL 17 tool module required');
const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'reports', 'coinremitter-test-' + randomBytes(8).toString('hex'));
await fs.mkdir(out, {recursive: true});
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pvp-coinremitter-'));
const listener = net.createServer();
await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const {default: EmbeddedPostgres} = await import(pathToFileURL(moduleFile).href);
const password = randomBytes(24).toString('hex');
const pg = new EmbeddedPostgres({databaseDir: path.join(dir, 'postgres'), port,
  user: 'postgres', password, persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', 'shared_buffers=64MB'],
  onLog() {}, onError() {}});
let child;
try {
  await pg.initialise(); await pg.start();
  const pool = new Pool({host: '127.0.0.1', port, user: 'postgres', password, database: 'postgres'});
  const database = 'coinremitter_synthetic_' + randomBytes(8).toString('hex');
  let version;
  try {
    version = (await pool.query('SHOW server_version')).rows[0].server_version;
    if (!version.startsWith('17.')) throw Error('PostgreSQL 17 required');
    await pool.query('CREATE DATABASE ' + database);
  } finally { await pool.end(); }
  const env = {};
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  Object.assign(env, {COINREMITTER_ISOLATED: '1',
    COINREMITTER_PG_MODULE: moduleFile,
    COINREMITTER_TEST_DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/${database}`,
    NOWPAYMENTS_ENABLED: '0', NOWPAYMENTS_SETTLEMENT_ENABLED: '0'});
  if (process.env.NODE_V8_COVERAGE) env.NODE_V8_COVERAGE = process.env.NODE_V8_COVERAGE;
  if(process.argv[3]){
    if(!path.isAbsolute(process.argv[3]))throw Error('Absolute optional DOM tool module required');
    env.COINREMITTER_DOM_MODULE=process.argv[3];
  }
  const files = (await fs.readdir(path.join(root, 'backend/coinremitter')))
    .filter(file => file.endsWith('.test.js')).filter(file=>!process.argv[4]||file===process.argv[4]).map(file => 'backend/coinremitter/' + file);
  if(process.argv[4]&&(!/^[a-z0-9-]+\.test\.js$/.test(process.argv[4])||files.length!==1))throw Error('Unknown focused synthetic test file');
  const chunks = [];
  const code = await new Promise((resolve, reject) => {
    child = spawn(process.execPath, ['--import', './scripts/payment-test-network.mjs', '--test',
      '--test-concurrency=1', ...files], {cwd: root, env, stdio: ['ignore', 'pipe', 'pipe']});
    child.stdout.on('data', data => chunks.push(data));
    child.stderr.on('data', data => chunks.push(data));
    child.once('error', reject); child.once('exit', resolve);
  });
  child = null;
  await fs.writeFile(path.join(out, 'tests.txt'), Buffer.concat(chunks));
  const summary = {exitCode: code, postgres: version, node: process.version, files,
    productionAccess: false, externalNetworkBlocked: true, output: out};
  await fs.writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  if (code !== 0) process.exitCode = 1;
} finally {
  child?.kill(); await pg.stop();
  console.log('Disposable PostgreSQL stopped; synthetic evidence retained.');
}
