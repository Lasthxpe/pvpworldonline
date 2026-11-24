import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';

const enabled = process.env.COINREMITTER_ISOLATED === '1';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('operator lab mock workflow binds loopback only, creates/checks/reopens a synthetic PG17 world and cleans up', {skip: !enabled, timeout: 45000}, async () => {
  const child = spawn(process.execPath, ['--import', './scripts/payment-test-network.mjs',
    'scripts/coinremitter-lab.mjs', process.env.COINREMITTER_PG_MODULE, '--mock'],
  {cwd: process.cwd(), env: process.env, stdio: ['pipe', 'pipe', 'pipe']});
  let output = '', exited = false;
  const completion = new Promise(resolve => child.once('exit', code => { exited = true; resolve(code); }));
  child.stdout.on('data', bytes => { output += bytes; });
  child.stderr.on('data', bytes => { output += bytes; });
  async function wait(predicate) {
    const deadline = Date.now() + 20000;
    while (!predicate()) {
      if (exited || Date.now() > deadline) throw Error('Lab workflow failed: ' + output.slice(-1800));
      await sleep(10);
    }
  }
  async function command(text) {
    const count = output.split('tcn> ').length;
    child.stdin.write(text + '\n'); await wait(() => output.split('tcn> ').length > count);
  }
  try {
    await wait(() => output.includes('tcn> '));
    assert.match(output, /MOCK TCN-only lab ready at http:\/\/127\.0\.0\.1:\d+\/ipn/);
    await command('create 1000 synthetic-lab-request');
    const id = /"id":"(cr-order-[a-f0-9]+)"/.exec(output)?.[1]; assert.ok(id);
    await command('orders'); await command('check ' + id); await command('evidence');
    await command('recover ' + id + ' invoice_1'); await command('check missing');
    await command('replay ' + id + ' Paid'); await command('replay ' + id + ' Paid');
    await command('replay ' + id + ' Pending'); await command('replay missing Paid');
    await command('review ' + id + ' missing');
    assert.match(output, /verified_test_payment/);
    await command('restart'); assert.match(output, /Reopened the same isolated world/);
    await command('check ' + id); await command('unknown');
    // Exercise the real bounded poll timer without accelerating its cadence.
    await sleep(16000);
    child.stdin.write('stop\n');
    assert.equal(await completion, 0);
    assert.equal(output.includes('test_credited'), false);
  } finally {
    if (!exited) { child.kill('SIGTERM'); await completion; }
  }
});

test('lab refuses missing credentials before any PostgreSQL or provider startup', {timeout: 10000}, async () => {
  const env = {...process.env};
  for (const name of Object.keys(env)) if (name.startsWith('COINREMITTER_TCN_')) delete env[name];
  const child = spawn(process.execPath, ['scripts/coinremitter-lab.mjs', '/not-used'],
    {env, stdio: ['ignore', 'ignore', 'pipe']});
  let errors = ''; child.stderr.on('data', bytes => { errors += bytes; });
  const code = await new Promise(resolve => child.once('exit', resolve));
  assert.notEqual(code, 0); assert.match(errors, /Explicit TCN-only controls and credentials required/);
});

for (const scenario of ['exact', 'underpayment', 'overpayment']) {
const invoiceCents = scenario === 'underpayment' ? '200' : '100';
test(`private ${scenario} connection creates exactly one USD invoice, keeps credits off and supports simple status`, {skip: !enabled, timeout: 30000}, async () => {
  const child = spawn(process.execPath, ['--import', './scripts/payment-test-network.mjs', 'scripts/coinremitter-lab.mjs',
    process.env.COINREMITTER_PG_MODULE, '--mock', '--one-dollar-observation'],
    {env: {...process.env, COINREMITTER_TCN_INVOICE_CENTS: invoiceCents, COINREMITTER_TCN_SCENARIO: scenario, COINREMITTER_TCN_DISCOVER_MERCHANT: '1', COINREMITTER_MOCK_OBSERVED_SHAPE: '1'}, stdio: ['pipe', 'pipe', 'pipe']});
  let output = '', exited = false;
  const completion = new Promise(resolve => child.once('exit', code => {exited = true; resolve(code);}));
  child.stdout.on('data', bytes => {output += bytes;}); child.stderr.on('data', bytes => {output += bytes;});
  async function wait(predicate) {
    const deadline = Date.now() + 15000;
    while (!predicate()) {if (exited || Date.now() > deadline) throw Error('One-dollar mock connection failed'); await sleep(10);}
  }
  async function command(value) {
    const count = output.split('tcn> ').length; child.stdin.write(value + '\n');
    await wait(() => output.split('tcn> ').length > count);
  }
  try {
    await wait(() => output.includes('tcn> '));
    assert.ok(output.includes(`USD ${invoiceCents === '200' ? '2.00' : '1.00'} verified by authenticated Get Invoice`));
    if (invoiceCents === '200') {
      assert.match(output, /"requestedUSD":"2.00"/);
      assert.match(output, /For 2 TCN due, pay 1 TCN/);
    }
    assert.match(output, /"diamondsCredited":0/);
    assert.equal(output.includes('"TCNExpected":null'), false);
    if (scenario !== 'exact') {
      assert.match(output, scenario === 'underpayment' ? /UNDERPAYMENT TEST/ : /OVERPAYMENT TEST/);
      assert.match(output, /no editable amount, DO NOT press an exact-payment button/);
    }
    await command('status'); await command('create 100 forbidden-second-invoice'); await command('orders');
    assert.equal(output.includes('internal_2'), false); assert.match(output, /One invoice already created/);
    child.stdin.write('stop\n'); assert.equal(await completion, 0);
  } finally {if (!exited) {child.kill('SIGTERM'); await completion;}}
});
}

test('unknown observation scenarios are refused before provider or database access', async () => {
  const child = spawn(process.execPath, ['scripts/coinremitter-lab.mjs', '/not-used', '--mock', '--one-dollar-observation'],
    {env: {...process.env, COINREMITTER_TCN_SCENARIO: 'unapproved'}, stdio: ['ignore', 'ignore', 'pipe']});
  let errors = ''; child.stderr.on('data', bytes => {errors += bytes;});
  assert.notEqual(await new Promise(resolve => child.once('exit', resolve)), 0);
  assert.match(errors, /Invalid observation scenario/);
});

test('lab rejects contradictory modes, invalid amounts and relative DB tools before side effects',async()=>{
  const cases=[
    {args:['--mock','--one-dollar-observation'],env:{COINREMITTER_TCN_INVOICE_CENTS:'999'},message:/Invalid observation invoice amount/},
    {args:['--mock'],env:{COINREMITTER_TCN_WEBHOOK_TEST:'1'},message:/Webhook test requires explicit private observation mode/},
    {args:['--mock','--one-dollar-observation'],env:{COINREMITTER_TCN_WEBHOOK_TEST:'1'},message:/Webhook test requires explicit private observation mode/},
    {args:['--mock'],env:{},message:/Absolute PostgreSQL 17 tool module required/}
  ];
  for(const item of cases){
    const env={...process.env};for(const name of Object.keys(env))if(name.startsWith('COINREMITTER_TCN_'))delete env[name];
    Object.assign(env,item.env);
    const child=spawn(process.execPath,['--import','./scripts/payment-test-network.mjs','scripts/coinremitter-lab.mjs','relative-unused',...item.args],{env,stdio:['ignore','pipe','pipe']});
    let errors='',output='';child.stderr.on('data',bytes=>{errors+=bytes;});child.stdout.on('data',bytes=>{output+=bytes;});
    assert.notEqual(await new Promise(resolve=>child.once('exit',resolve)),0);assert.match(errors,item.message);
    assert.equal(output.includes('lab ready'),false);
  }
});
