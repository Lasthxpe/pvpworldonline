import {digest, compare, requireValue} from '../backend/coinremitter/values.js';
import {invoiceFacts} from '../backend/coinremitter/invoice.js';
import {WALLET_PROFILE, walletInvoiceBinding, acceptWalletObservation} from '../backend/coinremitter/wallet-profile.js';

// Read-only diagnostic adapter for the ORIGINAL 24-hour bootstrap contract.
// It never adopts the legacy order or calls Runtime, settlement, or a grant API.
export class ExistingInvoiceShadow {
  constructor(original) {
    requireValue(original.usd_amount && compare(original.usd_amount, '1.00') === 0, 'shadow_source');
    const createdAt = Number(original.invoice_timestamp), expiresAt = Number(original.expire_on_timestamp);
    requireValue(Number.isSafeInteger(createdAt) && expiresAt - createdAt === 1440 * 60000, 'shadow_expiry_contract');
    this.proof = structuredClone(original);
    const id = 'cr-order-' + digest(['tcn-synthetic', 'connect-one-dollar']);
    this.order = {id, cents: 100, createdAt, generation: 0, verificationProfile: WALLET_PROFILE,
      reference: digest(id).slice(0, 30), priceReference: digest([id, 100]).slice(0, 30),
      originalDue: original.amount ?? original.total_amount?.TCN};
    this.expiresAt = expiresAt;
  }
  evaluate(data, wallet, now = Date.now()) {
    requireValue(digest([data.id, data.invoice_id]) === this.proof.invoiceHash, 'invoice_mismatch');
    requireValue(digest(data.wallet_id) === this.proof.walletHash && data.wallet_id === wallet.walletId, 'wallet_mismatch');
    requireValue(Number(data.invoice_timestamp) === this.order.createdAt &&
      Number(data.expire_on_timestamp) === this.expiresAt, 'shadow_expiry_changed');
    const config = {compatibilityProfile: WALLET_PROFILE, environment: 'tcn',
      wallet: wallet.walletId, network: wallet.network, merchant: null};
    const order = {...structuredClone(this.order), wallet: wallet.walletId, network: wallet.network};
    const binding = walletInvoiceBinding(data, order, config);
    const parsed = {...invoiceFacts(data, order, binding, {walletScoped: true}), expiresAt: this.expiresAt};
    const financialIssues = [...parsed.issues];
    const restriction = acceptWalletObservation(order, parsed,
      {baseSequence: order.walletCheckpoint?.sequence ?? 0, generation: 0}, now);
    if (restriction) parsed.issues.push(restriction);
    this.order = order;
    return {scope: 'read_only_legacy_contract_shadow', profile: WALLET_PROFILE,
      productionProfileParserExecuted: false, expiryContractMinutes: 1440,
      defaultProfileExpiryMinutes: 30, originalExpiryMatched: true,
      identityScope: 'authenticated_wallet', merchantVerified: false, referencesMatched: true,
      monetaryAndConfirmationChecksPassed: financialIssues.length === 0,
      confirmedTCN: parsed.confirmed, providerTimestamp: parsed.providerAt,
      issues: parsed.issues, checkpointSequence: order.walletCheckpoint?.sequence ?? 0,
      appliedToOriginalOrder: false, creditsEnabled: false, creationEnabled: false};
  }
}
