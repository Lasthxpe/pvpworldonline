import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {walletProfileMock} from '../../scripts/coinremitter-wallet-mock.mjs';

test('wallet mock matches observed omissions, keeps pending creation separate and refuses unknown invoices', async () => {
  const events = [], mock = walletProfileMock({wallet: 'synthetic_wallet', network: 'TestNet'}, e => events.push(e), () => 1800000000000);
  assert.equal((await mock.wallet()).coin_symbol, 'TCN');
  const created = await mock.create({amount: '1.00', custom_data1: 'reference', custom_data2: 'price'});
  assert.equal(created.status, 'Pending');
  assert.equal(created.expire_on_timestamp, '1800001800000');
  const paid = await mock.get(created.id);
  assert.equal(paid.status, 'Paid'); assert.equal(created.status, 'Pending');
  for (const name of ['merchant_id', 'amount', 'last_updated_date_timestamp']) assert.equal(Object.hasOwn(paid, name), false);
  await assert.rejects(mock.get('missing')); assert.equal(events.length, 1);
});

test('native wallet mode needs explicit invoice authorization and cannot mix with observation mode', async () => {
  for (const args of [[], ['--one-dollar-observation']]) {
    const child = spawn(process.execPath, ['scripts/coinremitter-lab.mjs', '/unused', '--wallet-profile-fulfillment', ...args],
      {env: {...process.env}, stdio: ['ignore', 'ignore', 'pipe']});
    let errors = ''; child.stderr.on('data', value => {errors += value;});
    assert.notEqual(await new Promise(resolve => child.once('exit', resolve)), 0);
    assert.match(errors, /Explicit one-invoice TCN authorization required|Separate wallet-profile test required/);
  }
});

test('wallet-profile lab uses PG17, credits one synthetic delivery, reopens and rejects a second invoice',
  {skip: process.env.COINREMITTER_ISOLATED !== '1', timeout: 45000}, async () => {
    const child = spawn(process.execPath, ['--import', './scripts/payment-test-network.mjs', 'scripts/coinremitter-lab.mjs',
      process.env.COINREMITTER_PG_MODULE, '--mock', '--wallet-profile-fulfillment'],
    {env: process.env, stdio: ['pipe', 'pipe', 'pipe']});
    let output = '', exited = false;
    const completion = new Promise(resolve => child.once('exit', code => {exited = true; resolve(code);}));
    child.stdout.on('data', value => {output += value;}); child.stderr.on('data', value => {output += value;});
    async function wait(predicate) {
      const deadline = Date.now() + 20000;
      while (!predicate()) {
        if (exited || Date.now() > deadline) throw Error('Synthetic wallet lab failed: ' + output.slice(-1200));
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    }
    async function command(value) {
      const count = output.split('tcn> ').length;
      child.stdin.write(value + '\n'); await wait(() => output.split('tcn> ').length > count);
    }
    try {
      await wait(() => output.includes('tcn> '));
      assert.match(output, /awaiting_independent_paid_recheck/);
      await command('health'); await new Promise(resolve => setTimeout(resolve, 1100));
      await command('status'); assert.match(output, /"testDiamondCents":100,"testCredited":true/);
      await command('restart'); await command('status'); await command('orders');
      await command('create 100 forbidden-second-invoice'); assert.match(output, /One invoice already created/);
      assert.equal(output.includes('wallet_mock_2'), false);
      await command('health'); assert.match(output, /"delivered":1/);
      child.stdin.write('stop\n'); assert.equal(await completion, 0);
    } finally {if (!exited) {child.kill('SIGTERM'); await completion;}}
  });
