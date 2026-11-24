import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from '../../engine.js';
import {Runtime} from '../runtime.js';
import {PostgresStore} from '../store.js';
import {parseAssetInvoice, verifyWallet, LIVE_PROFILE, liveNetworks} from './multi-asset.js';
import {observeAssetPurchase} from './purchase-domain.js';
import {PaymentCheckoutRouter} from '../payment-checkout-router.js';

function fixture(asset = 'BTC', store) {
  const game = new Engine([], {nearest: point => ({point})});game.join('synthetic', 'Synthetic');
  const policy = {asset, wallet: 'synthetic_wallet_' + asset, network: liveNetworks[asset], merchant: null,
    minimumConfirmations: 2, minimumDeposit: '0.00001'};
  const order = {id: 'synthetic_order', provider: 'coinremitter', mode: 'live', recordType: 'coinremitterOrder',
    verificationProfile: LIVE_PROFILE, player: 'synthetic', cents: 1000, asset, wallet: policy.wallet,
    network: policy.network, merchant: null, createdAt: 1800000000000, generation: 0,
    reference: 'synthetic_reference', priceReference: 'synthetic_price', invoice: 'synthetic_invoice',
    providerId: 'synthetic_provider', originalDue: '0.12500000', compatibilityExpiresAt: 1800001800000, reviews: {}};
  game.state.paymentOrders = {[order.id]: order};
  const data = {id: order.providerId, invoice_id: order.invoice, url: 'https://invoice.coinremitter.com/view/synthetic_provider',
    wallet_id: policy.wallet, coin_symbol: asset, blockchain_network_name: policy.network,
    chain_id: asset === 'BNB' ? '56' : undefined, custom_data1: order.reference, custom_data2: order.priceReference,
    fiat_currency: 'USD', usd_amount: '10.00', total_amount: {USD: '10.00', [asset]: '0.12500000'},
    paid_amount: {USD: '10.00', [asset]: '0.12500000'}, status: 'Paid', status_code: 1,
    expire_on_timestamp: '1800001800000', payment_history: [{txid:'synthetic_transaction',amount:'0.12500000',confirmation:'2',required_confirmations:'1'}]};
  const commits=[];
  const runtime = new Runtime(game, store ?? {commit: async (_state, context) => {commits.push(context);}});
  const check = now => {
    const current = game.state.paymentOrders[order.id];
    const context = {reason:'payment.coinremitter.purchase', walletVerification:{baseSequence:current.walletCheckpoint?.sequence ?? 0,generation:current.generation}};
    return runtime.run(g => observeAssetPurchase(g, order.id, data, policy, context, now), context);
  };
  return {game, order, data, policy, runtime, check, commits};
}

test('all four assets retain exact amounts, independent confirmations and a distinct checkpoint/receipt', async () => {
  for (const asset of Object.keys(liveNetworks)) {
    const f = fixture(asset);
    verifyWallet({...f.data, minimum_deposit_amount:'0.00001'}, f.policy);
    assert.equal(parseAssetInvoice(f.data,f.order,f.policy).money.totalCrypto,'0.12500000');
    await f.check(1800000000000); assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
    await f.check(1800000001000); await f.check(1800000002000);
    const account=f.game.state.players.synthetic;
    assert.equal(account.commerce.balanceCents,1500);assert.equal(account.commerce.bonusCents,500);
    assert.equal(account.commerce.credits.length,2);
    assert.equal(f.commits.filter(context=>context.receipt).length,1);
    assert.equal(f.order.walletCheckpoint.version,LIVE_PROFILE);
  }
});

test('asset/network/wallet substitution, missing policies, price/history/expiry and underconfirmation fail closed', async () => {
  const f=fixture('BNB');
  for(const patch of [{coin_symbol:'BTC'},{wallet_id:'other'},{blockchain_network_name:'TestNet'},
    {chain_id:'97'},{contract_address:'token'},{custom_data2:'other'},{merchant_id:null}])
    assert.throws(()=>parseAssetInvoice({...f.data,...patch},f.order,f.policy));
  for(const policy of [{...f.policy,minimumConfirmations:undefined},{...f.policy,minimumDeposit:'0'},
    {...f.policy,network:'wrong'},{...f.policy,asset:'TCN'}]) assert.throws(()=>parseAssetInvoice(f.data,f.order,policy));
  const changed=structuredClone(f.data);changed.payment_history[0].confirmation='1';
  assert.ok(parseAssetInvoice(changed,f.order,f.policy).issues.includes('unconfirmed'));
  for(const patch of [{usd_amount:'9.99'},{amount:'0.126'},{payment_history:[]},{expire_on_timestamp:'1800001700000'}])
    assert.ok(parseAssetInvoice({...f.data,...patch},f.order,f.policy).issues.length);
  assert.throws(()=>parseAssetInvoice(f.data,{...f.order,verificationProfile:'tcn-wallet-v1'},f.policy));
  await f.check(1800000000000);f.order.generation++;
  f.data.status='Pending';f.data.status_code=0;
  await f.check(1800000002000);assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
});

test('checkout defaults remain legacy and missing Coinremitter never silently falls back', async () => {
  const calls=[], legacy={create:(...args)=>calls.push(args),check:id=>'legacy:'+id}, coin={create:()=> 'coin',check:id=>'coin:'+id};
  const router=new PaymentCheckoutRouter(legacy);router.create('p',100,'request','btc');assert.equal(calls.length,1);
  assert.throws(()=>router.create('p',100,'request','btc','coinremitter'));
  assert.throws(()=>router.service('unknown'));
  const enabled=new PaymentCheckoutRouter(legacy,coin);
  assert.equal(enabled.create('p',100,'request','btc','coinremitter'),'coin');
  const runtime={game:{state:{paymentOrders:{a:{provider:'coinremitter'},b:{}}}},enqueue:fn=>Promise.resolve().then(fn)};
  assert.equal(await enabled.check(runtime,'a'),'coin:a');assert.equal(await enabled.check(runtime,'b'),'legacy:b');
  await assert.rejects(enabled.check(runtime,'missing'));
});

test('same display invoice identifier in different wallets cannot collide in paid credit receipts', async () => {
  const f=fixture('BTC');await f.check(1800000000000);await f.check(1800000001000);
  const second=fixture('LTC');second.order.id='second_order';f.game.state.paymentOrders.second_order=second.order;
  async function check(now){
    const order=f.game.state.paymentOrders.second_order;
    const context={reason:'payment.coinremitter.purchase',walletVerification:{baseSequence:order.walletCheckpoint?.sequence??0,generation:0}};
    await f.runtime.run(game=>observeAssetPurchase(game,order.id,second.data,second.policy,context,now),context);
  }
  await check(1800000002000);await check(1800000003000);
  const account=f.game.state.players.synthetic;
  assert.equal(account.commerce.balanceCents,2500);
  assert.equal(new Set(account.commerce.credits.map(row=>row.id)).size,3);
});

test('unqualified original obligations, late observations and hard incidents cannot enter paid fulfillment', async () => {
  const f=fixture();
  assert.throws(()=>parseAssetInvoice(f.data,{...f.order,originalDue:undefined},f.policy));
  assert.throws(()=>parseAssetInvoice(f.data,{...f.order,compatibilityExpiresAt:undefined},f.policy));
  assert.throws(()=>parseAssetInvoice({...f.data,expire_on_timestamp:null},f.order,f.policy));
  for(const expiry of ['1800000000000','1800003000000'])
    assert.ok(parseAssetInvoice({...f.data,expire_on_timestamp:expiry},f.order,f.policy).issues.includes('expiry_unqualified'));
  assert.ok(parseAssetInvoice(f.data,f.order,{...f.policy,minimumDeposit:'1'}).issues.includes('below_wallet_minimum'));
  for(const patch of [{wallet_id:'other'},{blockchain_network_name:'TestNet'},{contract_address:'other'}])
    assert.throws(()=>verifyWallet({...f.data,...patch},f.policy));
  const late=fixture();await late.check(1800001800001);
  assert.equal(late.game.state.players.synthetic.commerce.balanceCents,0);
  const blocked=fixture();blocked.order.reviews.hard={code:'dispute',state:'open'};
  await blocked.check(1800000000000);await blocked.check(1800000001000);
  assert.equal(blocked.game.state.players.synthetic.commerce.balanceCents,0);
  assert.throws(()=>observeAssetPurchase(f.game,'missing',f.data,f.policy,{},1800000000000));
  f.order.invoice=null;assert.throws(()=>observeAssetPurchase(f.game,f.order.id,f.data,f.policy,{},1800000000000));
});

test('PG17 multi-asset purchase and receipt rollback/reopen remain atomic', {skip:process.env.COINREMITTER_ISOLATED!=='1'}, async()=>{
  const options={databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL,world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-','')};
  const store=await new PostgresStore(options).open();let reopened;
  try{
    const f=fixture('BTC',store);await f.runtime.run(()=>{},{reason:'test.initialize'});await f.check(1800000000000);
    const query=store.writer.query.bind(store.writer);let fail=true;
    store.writer.query=async(sql,...args)=>{if(sql==='COMMIT'&&fail){fail=false;throw Error('synthetic SQL failure');}return query(sql,...args);};
    await assert.rejects(f.check(1800000001000));store.writer.query=query;
    assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
    await f.check(1800000002000);await store.close();reopened=await new PostgresStore(options).open();
    const state=await reopened.load();assert.equal(state.players.synthetic.commerce.balanceCents,1500);
    const receipts=await reopened.pool.query('SELECT revision FROM command_receipts WHERE world_id=$1',[options.world]);
    assert.equal(receipts.rowCount,1);assert.equal(Number(receipts.rows[0].revision),reopened.revision);
    const ledger=await reopened.pool.query("SELECT currency,count(*)::int AS n FROM currency_ledger WHERE world_id=$1 AND reason='payment.coinremitter.purchase' GROUP BY currency",[options.world]);
    assert.equal(ledger.rows.find(r=>r.currency==='diamonds').n,1);assert.equal(ledger.rows.find(r=>r.currency==='bonus_diamonds').n,1);
  }finally{await reopened?.close();if(store.writer)await store.close();}
});
