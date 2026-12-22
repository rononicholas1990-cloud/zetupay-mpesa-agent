require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Webhook needs raw body for signature verification
app.use('/webhook/zetupay', express.raw({ type: 'application/json' }));

// Other routes use JSON
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.use('/api/agents', require('./routes/agents'));
app.use('/api/deposit', require('./routes/deposit'));
app.use('/api/withdraw', require('./routes/withdraw'));
app.use('/webhook/zetupay', require('./routes/webhook'));

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
