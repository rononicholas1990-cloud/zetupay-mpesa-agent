const express = require('express');
const db = require('../db');
const router = express.Router();

// GET all agents
router.get('/', (req, res) => {
  const agents = db.prepare('SELECT * FROM agents WHERE status = ? ORDER BY created_at DESC').all('active');
  res.json({ success: true, data: agents });
});

// POST create agent
router.post('/', (req, res) => {
  const { agent_name, agent_number, zetupay_channel_id } = req.body;

  if (!agent_name || !agent_number) {
    return res.status(400).json({ success: false, message: 'agent_name and agent_number are required' });
  }

  try {
    const stmt = db.prepare(
      'INSERT INTO agents (agent_name, agent_number, zetupay_channel_id) VALUES (?, ?, ?)'
    );
    const result = stmt.run(agent_name, agent_number, zetupay_channel_id || null);
    const agent = db.prepare('SELECT * FROM agents WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ success: true, data: agent });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ success: false, message: 'Agent number already exists' });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE agent (soft delete)
router.delete('/:id', (req, res) => {
  const { id } = req.params;
  const stmt = db.prepare('UPDATE agents SET status = ? WHERE id = ?');
  const result = stmt.run('inactive', id);
  if (result.changes === 0) {
    return res.status(404).json({ success: false, message: 'Agent not found' });
  }
  res.json({ success: true, message: 'Agent deactivated' });
});

module.exports = router;
