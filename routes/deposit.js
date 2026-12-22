const express = require('express');
const db = require('../db');
const crypto = require('crypto');
const router = express.Router();

const ZETUPAY_BASE = process.env.ZETUPAY_BASE_URL || 'https://pay.zetupay.co.ke/api/v1';
const SECRET_KEY = process.env.ZETUPAY_SECRET_KEY;

// POST deposit (STK Push)
router.post('/', async (req, res) => {
  const { phone_number, amount, agent_id } = req.body;

  // Validation
  if (!phone_number || !amount) {
    return res.status(400).json({ success: false, message: 'phone_number and amount are required' });
  }

  const amountInt = parseInt(amount, 10);
  if (isNaN(amountInt) || amountInt < 1 || amountInt > 250000) {
    return res.status(400).json({ success: false, message: 'Amount must be between 1 and 250,000 KES' });
  }

  // Validate agent if provided
  let channelId = null;
  if (agent_id) {
    const agent = db.prepare('SELECT * FROM agents WHERE id = ? AND status = ?').get(agent_id, 'active');
    if (!agent) {
      return res.status(400).json({ success: false, message: 'Invalid or inactive agent' });
    }
    channelId = agent.zetupay_channel_id;
  }

  const reference = `DEP-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  // Insert transaction record
  const insertStmt = db.prepare(
    'INSERT INTO transactions (type, phone_number, amount, agent_id, reference, status) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const result = insertStmt.run('deposit', phone_number, amountInt, agent_id || null, reference, 'pending');
  const txnId = result.lastInsertRowid;

  try {
    const body = {
      amount: amountInt,
      phoneNumber: phone_number,
      reference: reference,
    };
    if (channelId) body.channelId = channelId;

    const response = await fetch(`${ZETUPAY_BASE}/payment/stk-push`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${SECRET_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': reference,
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok) {
      db.prepare('UPDATE transactions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .run('failed', txnId);
      return res.status(response.status).json({
        success: false,
        message: data.message || 'STK Push failed',
        error: data.error,
      });
    }

    // Update with ZetuPay reference
    db.prepare('UPDATE transactions SET zetupay_ref = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(data.checkoutRequestId || data.paymentKey || null, 'processing', txnId);

    res.json({
      success: true,
      data: {
        transaction_id: txnId,
        reference: reference,
        checkout_request_id: data.checkoutRequestId,
        status: 'processing',
        message: 'STK Push sent. Enter PIN on your phone.',
      },
    });
  } catch (err) {
    db.prepare('UPDATE transactions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run('failed', txnId);
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET transaction status
router.get('/status/:reference', (req, res) => {
  const { reference } = req.params;
  const txn = db.prepare('SELECT * FROM transactions WHERE reference = ? AND type = ?').get(reference, 'deposit');
  if (!txn) {
    return res.status(404).json({ success: false, message: 'Transaction not found' });
  }
  res.json({ success: true, data: txn });
});

module.exports = router;
