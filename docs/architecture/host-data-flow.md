# Host Data Flow

This page shows the host's side of an escrow: when the host acts, what the
host signs, and when the money arrives. The guest's flow and the dispute flow
are separate.

## Sequence diagram

```mermaid
sequenceDiagram
  actor Host
  participant App as Web App
  participant API as SafeTrust API
  participant TW as Trustless Work
  participant Stellar

  Note over Host,Stellar: 1. Guest has paid the deposit
  API-->>App: Status: funded
  App-->>Host: Deposit is in escrow

  Note over Host,Stellar: 2. Mark the stay completed
  Host->>App: Mark stay completed
  App->>API: POST /api/escrow/milestone-status
  API->>TW: Build milestone transaction
  TW-->>API: Unsigned XDR
  API-->>App: Unsigned XDR
  Host->>App: Signs in wallet
  App->>API: POST /api/escrow/send-transaction
  API->>TW: Send signed XDR
  TW->>Stellar: Submit
  API-->>App: Milestone: completed

  Note over Host,Stellar: 3. Guest approves and releases the funds
  Stellar-->>Host: USDC arrives in host wallet
  API-->>App: Status: completed
  App-->>Host: Deposit received
```

## Notes

- The host signs one transaction, to mark the stay completed. The escrow
  status stays `funded`; only the milestone changes.
- For hotel reservations, the API returns `409 STAY_NOT_FINISHED` until
  check-out has passed.
- The host cannot release the funds. `POST /api/escrow/release-funds` returns
  `403` for the host because the guest is the `releaseSigner`.

The statuses and endpoints match the handlers in
`apps/api/src/routes/escrow/`.
