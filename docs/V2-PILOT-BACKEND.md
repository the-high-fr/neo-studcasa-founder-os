# V2 pilot backend — development slice (not a production service)

V2 is the next commercial pilot, based on the V5 UI. The existing V4/V5 application and public domain are unchanged. This branch adds a private, local SQLite reference implementation of the wallet, AI request orchestration, and concierge mentor lifecycle. The UI remains the earlier simulated demo; there is no network-facing V2 endpoint, production authentication, deployment, actual payment, mentor notification, or enabled provider.

Run with Node 24 (built-in node:sqlite):
`node --test tests/*.test.mjs`

## Implemented and tested
- Operator grants synthetic credit with idempotent reference, founder-scoped wallet/history, available versus reserved balance and total pilot spend cap.
- Transactional reservation with replay and account collision protection, exact settlement from actual input/output token usage using the approved tariff snapshot, no duplicate debit. Ambiguous failures and quote overruns preserve reservation for operator reconciliation; release only on confirmed uncharged request.
- Server-only orchestration adapter with explicit opt-in and disabled-by-default live path; mock n8n integration exercised. No model configured or paid provider contacted.
- Concierge mentor request, offered slot/price/payout, conflict check, operator-confirmed payment reference, completion, cancellation and pending refund/recorded refund states. No real payment verification, messaging, availability integration or mentor delivery.

## Production prerequisites
1. Authenticated account and operator roles from a real identity provider, not the trusted actor test objects. Build owner-scoped HTTP routes and authorization tests. All operator actions server-only.
2. Port SQLite transaction semantics to a durable managed PostgreSQL database for Vercel; no filesystem ledger on serverless. Include an immutable event ledger for holds, releases, grants, expiry, debits and refunds, tenant RLS, global and per-period spending caps, reservation expiry/reconciliation, rate snapshots and audit trail. The local cap is lifetime/pilot spend, not a calendar monthly cap.
3. Price catalogue must include provider rounding, FX, reasoning/cached tokens/tool fees and approved commercial/data terms. Validate provider response and request ID, cap output and inputs, prove upper bound including system prompts, implement global circuit breaker, provider cost reconciliation; the current conservative estimate is a test scaffold, not guaranteed maximum actual supplier cost. Review uncertain timeout settlement; forbid uncontrolled retries.
4. Stripe or equivalent signed, idempotent webhook for real purchases; amounts, user and order validated against server-created order. Operator payment references in the test store are synthetic trusted inputs, not verified payments. Ensure separate purchased/sponsor credit balances, expiry, VAT/consumer/refunds/chargebacks, payouts.
5. Connect authenticated UX to wallet/mentor services; quote confirmation before request, show credit history, test with two real isolated accounts. Human verifies mentor qualification, availability, consent to share context, cancellation/expiry, no-show/reschedule, refund and payout. Real mentor calendar bookings only after opt-in. No private project context by default.
6. Review terms, privacy, retention, access and commercial resale permission; configure approved models and credentials only in secrets; approve an explicit spend cap before live test. Test with synthetic prompts and sandbox payments; then separate approval for production.

The development slice must not be used for real student data or live payments. No private partner documentation is committed.
