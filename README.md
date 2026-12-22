# ZetuPay M-Pesa Agent System

Store M-Pesa agent numbers and process deposits (STK Push) and withdrawals (B2C Payout) via ZetuPay.

## Quick Start

1. Clone the repo
2. Copy `.env.example` to `.env` and fill in your ZetuPay Secret Key
3. `npm install`
4. `npm start`
5. Open `http://localhost:3000`

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/agents` | List active agents |
| POST | `/api/agents` | Add an agent number |
| DELETE | `/api/agents/:id` | Deactivate an agent |
| POST | `/api/deposit` | Send STK Push (deposit) |
| GET | `/api/deposit/status/:reference` | Check deposit status |
| POST | `/api/withdraw` | Send B2C Payout (withdrawal) |
| POST | `/webhook/zetupay` | ZetuPay webhook receiver |

## Important Notes

- **No sandbox**: ZetuPay test and live keys both send real M-Pesa prompts. Test with KES 10 from your own phone [citation:1].
- **Webhook signature**: Must verify `x-zetupay-signature` using raw body before parsing JSON [citation:7].
- **B2C balance**: Withdrawals come from your prepaid B2C balance, not from STK Push sales. Top up first [citation:8].
- **Secret Key**: Never expose in frontend. STK Push rejects browser-originated requests with 403 [citation:5].

## Webhook Setup

In ZetuPay dashboard, set your Transaction Callback Endpoint to:
