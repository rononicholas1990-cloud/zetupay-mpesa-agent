const express = require('express');
const db = require('../db');
const crypto = require('crypto');
const router = express.Router();

const ZETUPAY_BASE = process.env.ZETUPAY_BASE_URL || 'https://pay.zetupay.co.ke/api/v1';
const SECRET_KEY = process.env.ZETUPAY_SECRET_KEY;

// POST withdraw (B2C Payout)
router.post('/', async (req, res) => {
  const { phone_number, amount } = req.body;

  if (!phone_number || !amount) {
    return res.status(400).json({ success: false, message: 'phone_number and amount are required' });
  }

  const amountInt = parseInt(amount, 10);
  if (isNaN(amountInt) || amountInt < 10) {
    return res.status(400).json({ success: false, message: 'Minimum withdrawal is 10 KES' });
  }

  const reference = `WD-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  const insertStmt = db.prepare(
    'INSERT INTO transactions (type, phone_number, amount, reference, status) VALUES (?, ?, ?, ?, ?)'
  );
  const result = insertStmt.run('withdraw', phone_number, amountInt, reference, 'pending');
  const txnId = result.lastInsertRowid;

  try {
    const response = await fetch(`${ZETUPAY_BASE}/payout/b2c`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountInt,
        phoneNumber: phone_number,
        identifier: reference,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      db.prepare('UPDATE transactions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .run('failed', txnId);
      return res.status(response.status).json({
        success: false,
        message: data.message || 'Payout failed',
        error: data.error,
      });
    }

    db.prepare('UPDATE transactions SET zetupay_ref = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(data.payoutID || null, data.status || 'processing', txnId);

    res.json({
      success: true,
      data: {
        transaction_id: txnId,
        reference: reference,
        payout_id: data.payoutID,
        status: data.status || 'processing',
        message: 'Withdrawal initiated.',
      },
    });
  } catch (err) {
    db.prepare('UPDATE transactions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run('failed', txnId);
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
