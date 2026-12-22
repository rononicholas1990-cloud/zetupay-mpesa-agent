const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const router = express.Router();

const SECRET_KEY = process.env.ZETUPAY_SECRET_KEY;

// POST webhook from ZetuPay
router.post('/', (req, res) => {
  // Verify signature
  const signatureHeader = req.get('x-zetupay-signature') || '';
  const parts = Object.fromEntries(
    signatureHeader.split(',').map((p) => p.split('='))
  );

  if (!parts.t || !parts.v1) {
    return res.status(401).send('Missing signature');
  }

  // Check timestamp freshness (5 min window)
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - parseInt(parts.t, 10)) > 300) {
    return res.status(401).send('Timestamp too old');
  }

  // Compute expected HMAC over <t>.<raw body>
  const rawBody = req.body.toString('utf8');
  const expected = crypto
    .createHmac('sha256', SECRET_KEY)
    .update(`${parts.t}.${rawBody}`)
    .digest('hex');

  // Constant-time comparison
  const valid =
    parts.v1.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(parts.v1), Buffer.from(expected));

  if (!valid) {
    return res.status(401).send('Invalid signature');
  }

  // Acknowledge immediately
  res.status(200).send('OK');

  // Process asynchronously
  try {
    const payload = JSON.parse(rawBody);
    handleWebhook(payload);
  } catch (err) {
    console.error('Webhook parse error:', err.message);
  }
});

function handleWebhook(payload) {
  // Payment success webhook
  if (payload.status === 'success' && payload.reference) {
    const txn = db.prepare('SELECT * FROM transactions WHERE reference = ?').get(payload.reference);
    if (!txn) {
      console.error('Unknown reference in webhook:', payload.reference);
      return;
    }

    // Idempotency: only update if not already success
    if (txn.status === 'success') return;

    db.prepare(
      'UPDATE transactions SET status = ?, mpesa_receipt = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
    ).run('success', payload.receiptNumber || payload.mpesaReceipt || null, txn.id);
  }

  // Payout webhook
  if (payload.payoutID || payload.identifier) {
    const ref = payload.identifier;
    if (!ref) return;

    const txn = db.prepare('SELECT * FROM transactions WHERE reference = ? AND type = ?').get(ref, 'withdraw');
    if (!txn) return;

    if (txn.status === 'success' || txn.status === 'failed') return;

    const newStatus = payload.status === 'completed' ? 'success' : payload.status;
    db.prepare(
      'UPDATE transactions SET status = ?, mpesa_receipt = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
    ).run(newStatus, payload.receiptNumber || null, txn.id);
  }
}

module.exports = router;
