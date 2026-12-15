// bKash tokenized checkout: create a payment, send the customer to bKash, then execute it when they come back.
// Addresses and field names are kept here only. Check them against the guide bKash gives you with your merchant keys.
const HOSTS = { sandbox: 'https://tokenized.sandbox.bka.sh/v1.2.0-beta', live: 'https://tokenized.pay.bka.sh/v1.2.0-beta' };

export function bkashPay({ mode = 'sandbox', username, password, appKey, appSecret }) {
  if (!username || !password || !appKey || !appSecret) return null;
  const base = HOSTS[mode];
  if (!base) throw new Error('BKASH_MODE must be sandbox or live');
  let token = null;

  async function post(path, body, headers) {
    const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`bKash answered ${res.status}`);
    return res.json();
  }
  async function call(path, body) {
    if (!token || token.until < Date.now()) {
      const t = await post('/tokenized/checkout/token/grant', { app_key: appKey, app_secret: appSecret }, { username, password });
      if (!t.id_token) throw new Error('bKash did not accept the merchant keys');
      token = { id: t.id_token, until: Date.now() + (Number(t.expires_in) || 3600) * 1000 - 300000 };
    }
    return post(path, body, { authorization: token.id, 'x-app-key': appKey });
  }
  const outcome = r => ({
    done: r.statusCode === '0000' && r.transactionStatus === 'Completed',
    trxId: r.trxID, amount: Number(r.amount), currency: r.currency, invoice: r.merchantInvoiceNumber ?? r.merchantInvoice,
  });

  return {
    mode,
    async create({ amount, invoice, payer, callbackURL }) {
      const r = await call('/tokenized/checkout/create', { mode: '0011', payerReference: payer, callbackURL, amount: amount.toFixed(2), currency: 'BDT', intent: 'sale', merchantInvoiceNumber: invoice });
      if (r.statusCode !== '0000' || !r.bkashURL) throw new Error(r.statusMessage || 'bKash could not start the payment');
      return { id: r.paymentID, url: r.bkashURL };
    },
    execute: async id => outcome(await call('/tokenized/checkout/execute', { paymentID: id })),
    query: async id => outcome(await call('/tokenized/checkout/payment/status', { paymentID: id })),
  };
}
