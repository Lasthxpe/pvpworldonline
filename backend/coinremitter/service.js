import {CoinremitterAdapter} from './adapter.js';
import {assertExperiment} from './config.js';
import {intent, bind, observe, publicOrder, review} from './domain.js';
import {invoiceBinding, parseInvoice, walletIdentity} from './invoice.js';
import {identifier, dollars, digest, requireValue} from './values.js';
import {sanitized, emit} from './evidence.js';
import {walletProfileEnabled, profileFence, walletInvoiceBinding, parseWalletInvoice} from './wallet-profile.js';
import {reconciliationHealth} from './health.js';

export class CoinremitterExperiment {
  constructor(runtime, config, adapter = new CoinremitterAdapter(config), now = Date.now, observer = () => {}) {
    this.runtime = runtime; this.config = config; this.adapter = adapter; this.now = now; this.observer = observer;
    this.isolation(); this.profile();
    this.stopped = false; this.active = false; this.notificationActive = false;
  }

  stop() { this.stopped = true; }
  isolation() {assertExperiment(this.runtime);}
  profile() {profileFence(this.runtime.game, this.config);requireValue(this.config.environment === 'tcn', 'not_test_environment');}
  reason(operation) {return 'payment.coinremitter.test.' + operation;}
  owns(order) {return order?.recordType === 'coinremitterOrder';}
  orderView(order) {return publicOrder(order);}
  newIntent(game, player, cents, request) {return intent(game, player, cents, request, this.config, this.now());}
  applyObservation(game, id, data, context) {return observe(game, id, data, this.config, context, this.now());}
  verification(order) {return walletProfileEnabled(this.config) ? {baseSequence: order.walletCheckpoint?.sequence ?? 0, generation: order.generation} : undefined;}
  nextDelay() {return 60000;}
  onNotification() {}
  isDue(order) {return this.owns(order) && order.invoice && !order.reconciliation.halted && order.reconciliation.nextAt <= this.now();}
  sanitize(data) {return sanitized(data);}

  health() {
    return this.runtime.enqueue(() => {
      const result = reconciliationHealth(this.runtime.game.state, this.config, this.now());
      result.stopped = this.stopped;
      result.runtimeUnavailable = [this.runtime.failed, this.runtime.store.failed].some(Boolean);
      if ([result.stopped, result.runtimeUnavailable].some(Boolean)) {
        result.checkoutEnabled = false; result.settlementEnabled = false;
      }
      return result;
    });
  }

  guard() {
    this.isolation();
    requireValue(!this.stopped && !this.config.emergency, 'emergency_stop', 503);
    requireValue(!this.runtime.failed && !this.runtime.store.failed, 'runtime_unavailable', 503);
    requireValue(this.runtime.depth < 4, 'backpressure', 503);
    requireValue((this.runtime.pendingCommands?.length ?? 0) < 8, 'backpressure', 503);
  }

  async exclusive(operation) {
    this.guard(); requireValue(!this.active, 'busy', 503);
    this.active = true;
    try { return await operation(); } finally { this.active = false; }
  }

  async wallet() {
    const result = await this.adapter.wallet();
    this.guard(); return walletIdentity(result, this.config);
  }

  create(player, cents, request,preparation) {
    requireValue(this.config.enabled && this.config.settlement, 'checkout_disabled', 503);
    return this.exclusive(() => this.createOnce(player, cents, request,preparation));
  }

  async createOnce(player, cents, request,preparation) {
    const saved = await this.runtime.run(async game => {
      this.guard();if(this.admit)await this.admit(game,player,cents,request);return this.newIntent(game, player, cents, request,preparation);
    }, {reason: this.reason('intent')});
    if (!saved.created) return this.orderView(saved.order);
    let walletEvidence,creationAttempted=false;
    try {
      walletEvidence=this.preparedWallet?.(preparation)??await this.wallet({priority:'creation'});
      creationAttempted=true;
      const data = await this.createInvoice({amount: dollars(cents), [this.config.fiatParameter ?? 'fiat_currency']: 'USD',
        name: this.config.invoiceName ?? 'PvP World Online TCN test', custom_data1: saved.order.reference,
        custom_data2: saved.order.priceReference, expiry_time_in_minutes: '30',
        notify_url: this.config.notifyURL ?? ''});
      const binding = this.bindInvoice(data, saved.order);
      let parsed;
      try { parsed = this.parsePayment(data, saved.order); }
      catch { parsed = null; }
      await this.runtime.run(game => {
        this.guard(); this.saveCreated(game.state.paymentOrders[saved.order.id], game, binding, parsed, data,walletEvidence);
      }, {reason: this.reason('binding')});
      return this.status(player).find(order => order.id === saved.order.id);
    } catch (error) {
      await this.recordCreationFailure(saved.order.id,error,creationAttempted);
      throw error;
    }
  }
  async recordCreationFailure(id,error,attempted){
    if(!this.runtime.failed&&!this.runtime.store.failed)await this.markUnknown(id,!attempted||error.providerDispatched===false);
  }

  bindInvoice(data, order) {
    return walletProfileEnabled(this.config) ? walletInvoiceBinding(data, order, this.config) : invoiceBinding(data, order, this.config);
  }
  createInvoice(fields){return this.adapter.create(fields);}

  parsePayment(data, order) {
    return walletProfileEnabled(this.config) ? parseWalletInvoice(data, order, this.config) : parseInvoice(data, order, this.config);
  }

  saveCreated(order, game, binding, parsed, data) {
    bind(game, order, binding); order.status = 'waiting';
    if (parsed) {
      order.originalDue = parsed.money.due;
      if (walletProfileEnabled(this.config) && parsed.expiresAt) order.compatibilityExpiresAt = parsed.expiresAt;
    } else {
      order.status = 'observation'; review(order, 'creation_schema_unqualified', this.sanitize(data), this.now());
    }
  }

  markUnknown(id,notDispatched=false) {
    return this.runtime.run(game => {
      const order = game.state.paymentOrders[id];
      if (!order.invoice) order.status = notDispatched?'creation_rejected':'creation_unknown';
    }, {reason: this.reason('creation_unknown')});
  }

  status(player) {
    return Object.values(this.runtime.game.state.paymentOrders ?? {})
      .filter(order => this.owns(order) && order.player === player).map(order => this.orderView(order));
  }

  acknowledgeReview(id, caseId, request) {
    identifier(request); requireValue(request.length >= 8, 'request');
    this.guard();
    return this.runtime.run(game => {
      this.guard(); const order = game.state.paymentOrders?.[id];
      requireValue(this.owns(order), 'order');
      const entry = order.reviews[caseId]; requireValue(entry, 'review');
      order.operations ??= {};
      const hash = digest([id, caseId]), old = order.operations[request];
      if (old) { requireValue(old.hash === hash, 'request_reused'); return {ok: true}; }
      requireValue(Object.keys(order.operations).length < 32, 'operation_budget');
      entry.state = 'reviewed'; entry.reviewedAt = this.now();
      order.operations[request] = {hash, at: this.now(), kind: 'reviewed_no_grant'};
      return {ok: true};
    }, {reason: this.reason('review')});
  }

  check(id, recoveryInvoice) {
    requireValue(this.config.settlement, 'settlement_disabled', 503);
    return this.exclusive(() => this.checkOnce(id, recoveryInvoice));
  }

  async checkOnce(id, recoveryInvoice) {
    const order = await this.runtime.enqueue(() => {
      const saved = this.runtime.game.state.paymentOrders?.[id];
      requireValue(this.owns(saved), 'order');
      return structuredClone(saved);
    });
    const invoice = recoveryInvoice ?? order.invoice;
    if (!invoice) return {checked: false};
    identifier(invoice);
    try {
      await this.wallet();
      const data = await this.adapter.get(invoice);
      requireValue(data.invoice_id === invoice, 'invoice_mismatch');
      const context = {reason: this.reason('settlement')};
      const verification = this.verification(order);
      if (verification) context.walletVerification = verification;
      return await this.runtime.run(game => {
        this.guard(); this.applyObservation(game, id, data, context);
        const current = game.state.paymentOrders[id];
        current.reconciliation = {failures: 0, nextAt: this.now() + this.nextDelay(current),
          checkedGeneration: order.generation, lastSuccess: this.now()};
        return this.orderView(current);
      }, context);
    } catch (error) {
      if (!this.runtime.failed && !this.runtime.store.failed&&!this.config.emergency&&!this.stopped) await this.recordFailure(id, error);
      throw error;
    }
  }

  recordFailure(id, error) {
    return this.runtime.run(game => {
      const order = game.state.paymentOrders[id], previous = order.reconciliation;
      const deferred=['coinremitter_provider_queue_full','coinremitter_provider_queue_timeout','coinremitter_provider_cooldown','coinremitter_operation_cancelled','coinremitter_backpressure'];
      if(deferred.includes(error.code)){order.reconciliation={...previous,nextAt:this.now()+Math.max(1000,error.retryAfterMs??5000),deferredAt:this.now(),deferredReason:error.code};return;}
      const failures = previous.failures + 1;
      const code = String(error.code ?? 'persistence_failure');
      const transient = ['coinremitter_provider_timeout', 'coinremitter_provider_unavailable',
        'coinremitter_provider_rate_limit', 'coinremitter_provider_http', 'coinremitter_provider_throttled', 'coinremitter_backpressure'];
      const halted = failures >= 8 || !transient.includes(code);
      order.reconciliation = {...previous, failures, halted, lastError: transient.includes(code) ? code : 'review_required',
        nextAt: this.now() + Math.max(error.retryAfterMs??0,Math.min(3600000,60000*2**Math.min(failures-1,6)*(1+.2*(this.config.retryRandom?.()??Math.random()))))};
      if (halted) review(order, 'verification_failure', {code: order.reconciliation.lastError}, this.now());
    }, {reason: this.reason('failure')});
  }

  async notification(data, {source = 'untrusted_http'} = {}) {
    this.guard(); requireValue(this.config.settlement, 'settlement_disabled', 503);
    requireValue(!this.notificationActive, 'callback_busy', 503);
    identifier(data.id); identifier(data.invoice_id);
    this.notificationActive = true;
    try {
      return await this.notifyOnce(data,{source});
    }finally{this.notificationActive=false;}
  }

  async notifyOnce(data,{source='untrusted_http',orderId}={}){
    this.guard();requireValue(this.config.settlement,'settlement_disabled',503);identifier(data.id);identifier(data.invoice_id);
      await this.runtime.run(game => {
        this.guard();
        const order = orderId?game.state.paymentOrders?.[orderId]:Object.values(game.state.paymentOrders ?? {}).find(row =>
          row.providerId === data.id && row.invoice === data.invoice_id && this.owns(row));
        requireValue(this.owns(order)&&order.providerId===data.id&&order.invoice===data.invoice_id, 'unknown_invoice', 404);
        const hash = digest(data);
        if (order.notifications.includes(hash)) return;
        order.notifications.push(hash); order.notifications = order.notifications.slice(-16);
        order.generation++; order.lastNotificationAt = this.now();
        this.onNotification(order);
      }, {reason: this.reason('notification')});
      const origin = source === 'synthetic_replay' ? source : 'untrusted_http';
      emit(this.observer, {operation: 'callback', origin, at: this.now(), response: this.sanitize(data)});
      return {ok: true};
  }

  async reconcile() {
    this.guard(); requireValue(this.config.settlement, 'settlement_disabled', 503);
    const selected = await this.runtime.enqueue(() => Object.values(this.runtime.game.state.paymentOrders ?? {})
      .filter(order => this.isDue(order))
      .sort((a, b) => a.reconciliation.nextAt - b.reconciliation.nextAt)[0]?.id);
    if (selected) return this.check(selected);
    return {checked: false};
  }
}
