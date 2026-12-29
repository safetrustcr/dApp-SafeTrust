# Agent API

The agent API lets an AI agent acting for a guest search, hold, and prepare a
booking — while the guest keeps control of the money. The agent can ask; only
the guest can approve a deposit, change spending limits, or sign for the
deposit itself.

In this repo (dApp-SafeTrust) the routes live under **`/api/agent/*`**, served
by `apps/api`. The standalone backend exposes the same surface under
**`/api/v1/agent/*`** — paths below are written relative to the dApp prefix;
swap the prefix when calling the backend.

## Actor sessions

Every request is authenticated as one of two actors, distinguished by an
**actor claim** on the session:

- **User session** — the guest themselves, signed in normally. Full access to
  their own approvals, limits, and activity.
- **Agent session** — an agent acting on behalf of a guest, minted with the
  `actor: 'agent'` custom claim (anything else reads as a user session). The
  session is bound to that guest's account, but it is
  deliberately weaker than the guest's own session.

An agent session can **never**:

- approve or decline a deposit approval request,
- `PUT` (change) the guest's spending limits, or
- confirm a deposit.

Those actions require a user session. More generally, an agent session may only
use an explicit allow list (`apps/api/src/middleware/require-actor.ts`): creating
and reading approval requests, reading limits, and the `/api/v1/bookings` routes.
Every other route answers 403. This is enforced server-side from the
actor claim, not by hiding UI: an agent presenting a valid session for the
right guest still gets refused.

## Linking an agent wallet (#650)

1. The guest calls `POST /api/agent/wallets/challenge` with `wallet_address` and
   gets a SEP-10 `transaction` and its `network_passphrase`.
2. The **agent's wallet** signs that transaction.
3. The guest sends it to `POST /api/agent/wallets` as `signed_transaction`, with
   the same `wallet_address` and an optional `label`.
4. The agent signs in through `/api/auth/wallet/challenge` and `/verify`, and
   exchanges the custom token with Firebase as usual.

The link challenge has its own SEP-10 home domain (`agent-link.<domain>`) and a
memo derived from the guest's uid, so it cannot be used to sign in, a sign-in
signature cannot be used to link, and no other account can use it. A wallet
registered to a person in `user_wallets` cannot be linked.

**The agent's token never carries the guest's uid.** Hasura and Firebase accept
ID tokens directly, so such a token would have the guest's full rights outside
this API. The token holds the agent's own uid with the claims `actor: 'agent'`
and `wallet`; `apps/api` finds the guest through the active link on each request.

After a revoke the agent's next request returns 401. Links are cached for at most
60 seconds, which only matters when another API instance handled the revoke.

## Routes

| Method | Path | Actor | Description |
|---|---|---|---|
| `POST` | `/api/agent/wallets/challenge` | **user only** | Get the transaction an agent wallet signs to be linked |
| `POST` | `/api/agent/wallets` | **user only** | Link the agent wallet with the signed transaction |
| `GET` | `/api/agent/wallets` | **user only** | List the guest's active agent wallets |
| `DELETE` | `/api/agent/wallets/:id` | **user only** | Revoke a link |
| `POST` | `/api/agent/approvals` | agent | Create a deposit approval request for an engagement; amounts are taken from the escrow, not the request body |
| `GET` | `/api/agent/approvals` | **user only** | List the guest's approval requests |
| `GET` | `/api/agent/approvals/:id` | user, agent | Fetch one approval request (a lapsed pending/approved request reads as `expired`) |
| `POST` | `/api/agent/approvals/:id/approve` | **user only** | Guest approves the deposit |
| `POST` | `/api/agent/approvals/:id/decline` | **user only** | Guest declines the deposit |
| `POST` | `/api/agent/approvals/:id/confirm` | **user only** | Guest confirms the guest-signed deposit transaction (records its hash; the request becomes `used`) |
| `GET` | `/api/agent/limits` | user, agent | Read the guest's spending limits (defaults below if never set) |
| `PUT` | `/api/agent/limits` | **user only** | Set the guest's spending limits |
| `GET` | `/api/agent/activity` | **user only** | Agent payment activity and current-session spend (see session window rule) |

Approval requests move through `pending → approved → used`, or end as
`declined` / `expired`. At most one live (`pending` or `approved`) request
exists per engagement, enforced by a partial unique index, so agent retries
cannot stack duplicate deposit requests for the same booking.

## Spending limits

Limits cap what the agent may spend on the guest's behalf. Amounts are
decimal strings in USDC with up to 7 decimals. When the guest has never set
limits, the defaults are:

| Limit | Default | Meaning |
|---|---|---|
| `max_per_call` | `0.1000000` USDC | Most a single agent-paid call (e.g. one x402 request) may cost |
| `session_budget` | `0.1500000` USDC | Session spend target reported by activity; cumulative enforcement is not implemented yet (see below) |
| `max_deposit` | `200.0000000` USDC | Largest deposit an approval request may ask the guest to approve |

`max_per_call` must not exceed `session_budget` (validated on `PUT` and by a
database check). The agent may read limits but never change them.

## Activity and the session window

`GET /api/agent/activity` returns the guest's agent payments (the
`agent_payments` ledger: kind, protocol, amount, status, transaction hash,
and the apartment/reservation they relate to) plus the spend for the
**current session**.

There is no explicit session record. The current session is derived from the
payment timestamps: it is the run of payments **after the last gap of more
than 2 hours** between consecutive payments. Walking backwards from the most
recent payment, the session continues while each gap is at most 2 hours and
stops at the first gap over 2 hours; everything older belongs to a
previous session. Session spend is the sum over that window and is reported
against `session_budget`, but cumulative session-budget enforcement is not
implemented in this change: only `max_per_call` (per paid call) and
`max_deposit` (per approval request) are enforced server-side today.

## Guest-signed deposits (#655)

The deposit is the guest's money, so the guest signs for it:

1. The agent prepares the booking and creates an approval request
   (`POST /api/agent/approvals`) with the deposit, remaining, and total
   amounts from the escrow.
2. The guest reviews the request in their own session and approves or
   declines it. The agent cannot do this step, even for its own request.
3. On approval, the deposit transaction is built for the **guest's wallet**
   and the guest signs it. The agent never holds, receives, or can use the
   deposit signing key.
4. The guest confirms with the signed transaction
   (`POST /api/agent/approvals/:id/confirm`); the approval is consumed
   (`used`) exactly once.

An agent calling the generic escrow `/submit` path for a deposit is
**refused** — there is no route by which an agent session submits a deposit
transaction. Small agent-paid fees are different: those are still paid by the
agent from its own wallet (subject to `max_per_call`; cumulative
`session_budget` enforcement is not implemented yet) and
recorded in the activity ledger; only the deposit itself is guest-signed.

Agent activity also surfaces in the booking conversation as automated
messages (`agent_hold_placed`, `agent_booking_created`,
`agent_deposit_approved`, `agent_deposit_declined`).

## Data model

Migration `1795600000000_agent_approvals_limits_activity` adds:

- `public.agent_approval_requests` — one row per approval request (guest,
  escrow, engagement, apartment, agent wallet, amounts, status, expiry,
  decision and transaction hash).
- `public.agent_spending_limits` — one row per guest; absence of a row means
  the defaults above.
- `public.agent_payments` — the activity ledger behind `/activity`.

All three tables are tracked in Hasura for `apps/api` admin-secret writes
only; guests and agents reach them exclusively through this API.

## Dependencies

The x402 paid routes (**#651**) are **not yet merged**. The price-limit check
that refuses an agent-paid call priced above `max_per_call` is implemented
and ready, but until #651 lands there is no x402 middleware calling it, so
per-call pricing enforcement activates when those routes are wired up. The
approvals, limits, and activity surface described here does not depend on
#651.
