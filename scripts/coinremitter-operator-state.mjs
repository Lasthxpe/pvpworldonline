// Presentation and polling for the observation lab, independent of provider I/O.
export function observationStatus(order, account, {requestedUSD, webhook, callbackHints}) {
  if (order.testCreditedAt || account.commerce.balanceCents !== 0) throw Error('Observation-only invariant failed');
  const observation = order.observation;
  const result = {providerStatus: observation?.status ?? 'Awaiting verification', requestedUSD,
    providerUSD: observation?.money.usd ?? null, TCNExpected: observation?.money.due ?? null,
    TCNReceived: observation?.money.paid ?? null, TCNConfirmed: observation?.confirmed ?? null, diamondsCredited: 0};
  if (webhook) result.untrustedWebhookHints = callbackHints;
  return result;
}

export async function pollObservation({busy, check, show, artifact}) {
  if (busy()) return;
  try {await check(); show();}
  catch (error) {
    const code = typeof error.code === 'string' && /^coinremitter_[a-z_]{1,60}$/.test(error.code) ? error.code : 'failed';
    artifact({operation: 'reconcile_failure', code});
  }
}
