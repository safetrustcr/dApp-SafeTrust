# Guest Data Flow

This page shows the guest's full escrow flow, from booking an apartment to
releasing the funds to the host. It matches the handlers in
`apps/api/src/routes/escrow/`.

```mermaid
sequenceDiagram
  actor Guest
  participant App as Web App
  participant API as SafeTrust API
  participant TW as Trustless Work
  participant Stellar

  Note over Guest,Stellar: 1. Book and deploy the escrow
  Guest->>App: Book apartment
  App->>API: POST /api/escrow/deploy
  API->>TW: Build deploy transaction
  TW-->>API: Unsigned XDR
  API-->>App: Unsigned XDR
  Guest->>App: Signs in wallet
  App->>API: POST /api/escrow/send-transaction
  API->>TW: Send signed XDR
  TW->>Stellar: Submit
  API-->>App: Status: created

  Note over Guest,Stellar: Steps 2 to 4 repeat the same build, sign and send round trip

  Note over Guest,Stellar: 2. Pay the deposit
  Guest->>App: Fund Escrow and sign
  App->>API: POST /api/escrow/fund
  API->>TW: Fund escrow
  TW->>Stellar: USDC moves from guest to contract
  API-->>App: Status: funded

  Note over Guest,Stellar: 3. Approve, after the host marks the stay completed
  Guest->>App: Approve Milestone and sign
  App->>API: POST /api/escrow/approve-milestone
  API->>TW: Approve milestone
  TW->>Stellar: Milestone approved
  API-->>App: Status: milestone_approved

  Note over Guest,Stellar: 4. Release the funds
  Guest->>App: Release Funds and sign
  App->>API: POST /api/escrow/release-funds
  API->>TW: Release funds
  TW->>Stellar: USDC moves from contract to host
  API-->>App: Status: completed
```

## Notes

- The build endpoints return an unsigned XDR. Nothing reaches Stellar until
  the signed XDR is sent to `POST /api/escrow/send-transaction`.
- The guest signs four transactions: deploy, fund, approve and release.
- The guest is both `approver` and `releaseSigner`.
