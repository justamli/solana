# OSM (Open Sesame) Token — Design Document

> **Version:** 1.1
> **Date:** 2026-03-09
> **Status:** Phase 1 Complete — Deployed on Devnet
> **Network:** Solana (Devnet → Mainnet)

---

## 1. Overview

**Open Sesame (OSM)** is a multi-purpose utility token on the Solana blockchain. It powers an ecosystem of platform fees, gated access, staking, in-app currency, and tipping — while being tradeable on crypto exchanges.

![OSM Token Icon](./osm_token_icon.png)

### Key Facts

| Parameter | Value |
|---|---|
| **Token Name** | Open Sesame |
| **Symbol** | OSM |
| **Token Standard** | SPL Token (legacy) |
| **Supply Model** | Inflationary (no hard cap) |
| **Initial Supply** | 1,000,000,000 (1 Billion) |
| **Decimals** | 6 |
| **Mint Authority** | Multisig 2-of-3 (Squads Protocol) |
| **Freeze Authority** | Enabled (sanctions compliance) |
| **Initial Distribution** | All to single treasury wallet |
| **Deploy Target** | Solana Devnet first, then Mainnet |

### Devnet Deployment (Live)

| Parameter | Value |
|---|---|
| **Mint Address** | `7XHTnjxTaC5xq5W98DqJQMnSmyFq3oev579iPnHNzDkW` |
| **Treasury Account** | `E2jP7vC9w9ksKt4krB55WHxEBrcKWdgArnteHu1889HQ` |
| **Mint Authority** | `2HRue6Ks4vcdrA6ZV3pvTrXYUj8gNPbU2KxExACN5APm` |
| **Freeze Authority** | `2HRue6Ks4vcdrA6ZV3pvTrXYUj8gNPbU2KxExACN5APm` |
| **Update Authority** | `2HRue6Ks4vcdrA6ZV3pvTrXYUj8gNPbU2KxExACN5APm` |
| **Metadata PDA** | `2ksyuHmdYGqK6NbdjqecxcKhHmdJZ1VDrNhdkPNzncnW` |
| **Explorer** | [View on Solana Explorer](https://explorer.solana.com/address/7XHTnjxTaC5xq5W98DqJQMnSmyFq3oev579iPnHNzDkW?cluster=devnet) |

> [!NOTE]
> Mint, freeze, and update authorities are currently held by a single dev wallet. These will be transferred to a 2-of-3 multisig in Phase 2.

---

## 2. Token Specifications

### 2.1 Supply Model

- **Inflationary**: New OSM tokens can be minted over time with no hard cap
- **Mint Authority**: Controlled by a 2-of-3 multisig wallet via Squads Protocol
- **Use Cases for Minting**: Staking rewards, ecosystem incentives, partnerships

### 2.2 Decimals

- **6 decimal places** (matching USDC convention on Solana)
- Smallest unit: `0.000001 OSM`
- Raw amount for 1 OSM: `1,000,000`

### 2.3 Authorities

| Authority | Setting | Holder |
|---|---|---|
| **Mint Authority** | Enabled | Multisig wallet (2-of-3 via Squads) |
| **Freeze Authority** | Enabled | Multisig wallet (2-of-3 via Squads) |
| **Update Authority** (metadata) | Enabled | Multisig wallet (2-of-3 via Squads) |

### 2.4 Metadata

- Standard: **Metaplex Token Metadata**
- Name: `Open Sesame`
- Symbol: `OSM`
- URI: Points to off-chain JSON with icon, description, and attributes
- Icon: Golden gateway design (generated)

### 2.5 Initial Distribution

All 1,000,000,000 OSM minted to a **single treasury wallet**. Allocation to specific categories (team, staking pool, liquidity, etc.) will be decided in a future phase.

---

## 3. Token Use Cases

| Use Case | Description | Phase |
|---|---|---|
| **Platform Fees** | Pay transaction/service fees within the ecosystem | Future |
| **Gated Access** | Hold OSM to unlock premium features or content | Future |
| **Staking** | Lock tokens to earn rewards | Future |
| **In-App Currency** | Buy/sell digital goods, NFTs, or in-app items | Future |
| **Tipping / Creator Economy** | Users tip or pay creators directly | Future |
| **Exchange Trading** | Tradeable on DEXs and CEXs (e.g., BTSE) | Future |

---

## 4. Compliance Architecture

### 4.1 Strategy

**Reactive compliance** using SPL Token's freeze authority + Chainalysis Sanctions Screening API.

- Chainalysis API is **free** for crypto projects
- Sanctioned wallets are **frozen after detection** (cannot send or receive OSM)
- All transaction data is stored for **audit trail**

> [!IMPORTANT]
> With SPL Token, compliance is reactive — transfers from sanctioned addresses succeed initially but the account is frozen once detected. For proactive blocking (pre-transfer), Token-2022 with Transfer Hooks would be required. This trade-off was accepted to maximize exchange compatibility.

### 4.2 Monitoring Pipeline

Fully serverless, event-driven architecture on AWS:

```
┌─────────┐    ┌────────┐    ┌─────────────┐    ┌──────────────────┐
│ Solana   │───→│ Helius │───→│ API Gateway │───→│ Lambda 1         │
│ Network  │    │Webhook │    │  (HTTPS)    │    │ (Receiver)       │
└─────────┘    └────────┘    └─────────────┘    │                  │
                                                │ • Validate input │
                                                │ • Save raw data  │
                                                │   to S3          │
                                                └────────┬─────────┘
                                                         │
                                                         ▼
                                                ┌────────────────┐
                                                │ S3 Bucket       │
                                                │ (Raw txn data)  │
                                                └───────┬────────┘
                                                        │
                                                   S3 Event
                                                        │
                                                        ▼
                                                ┌───────────────┐
                                                │ SNS Topic      │
                                                │ (Fan-out)      │
                                                └───────┬───────┘
                                                        │
                                                        ▼
                                                ┌──────────────────┐
                                                │ Lambda 2          │
                                                │ (Processor)       │
                                                │                  │
                                                │ 1. Read from S3  │
                                                │ 2. Parse OSM txns│
                                                │ 3. Check          │
                                                │    Chainalysis    │
                                                │ 4. Freeze if      │
                                                │    sanctioned     │
                                                │ 5. Write to DB   │
                                                └────────┬─────────┘
                                                         │
                                                         ▼
                                                ┌──────────────┐
                                                │  DynamoDB     │
                                                │  • audit_log  │
                                                │  • sanctions  │
                                                │  • txn_status │
                                                └──────────────┘
```

### 4.3 Component Responsibilities

#### Lambda 1 — Receiver
- Receives Helius webhook POST
- Validates payload structure
- Saves raw transaction data to S3 (JSON)
- Returns 200 immediately (fast, never drops data)

#### S3 Bucket — Durable Storage
- Stores every raw transaction as a JSON object
- Key format: `transactions/{year}/{month}/{day}/{txn_signature}.json`
- Lifecycle policy: Archive to Glacier after 90 days (cost optimization)
- Acts as immutable audit trail for regulators

#### SNS Topic — Event Fan-Out
- Triggered by S3 `ObjectCreated` event
- Currently routes to Lambda 2 (sanctions processor)
- Future subscribers: analytics, alerts, dashboards

#### Lambda 2 — Processor
- Reads raw transaction data from S3
- Parses OSM-relevant transfers (sender, receiver, amount)
- Calls Chainalysis Sanctions Screening API with wallet addresses
- If sanctioned: calls Solana to freeze the token account
- Writes processing result to DynamoDB (audit log)

#### DynamoDB — State & Audit
- **audit_log** table: Every processed transaction with sanctions check result
- **sanctioned_addresses** table: Cache of known sanctioned addresses
- **frozen_accounts** table: Record of all frozen token accounts

### 4.4 Chainalysis Integration

- **API**: Sanctions Screening API (free for crypto projects)
- **Access**: Request via form at chainalysis.com
- **Check**: Query wallet address → returns sanctioned (true/false)
- **Caching**: Cache results in DynamoDB to reduce API calls (TTL: 24 hours)
- **Devnet**: Use mocked sanctions data for testing

### 4.5 Future SNS Subscribers (Easy to Add)

```
                    ┌──→ Lambda 2 (Sanctions Processor)   [current]
                    │
SNS Topic ──────────┼──→ Lambda 3 (Analytics / Metrics)   [future]
                    │
                    ├──→ Lambda 4 (Alert / Notifications)  [future]
                    │
                    └──→ SQS → Other services              [future]
```

---

## 5. Infrastructure

### 5.1 RPC Provider

**Helius** — Solana-native RPC provider

| Aspect | Details |
|---|---|
| **Provider** | Helius (helius.dev) |
| **Devnet Plan** | Free ($0/mo, 1M credits, 10 RPS) |
| **Mainnet Plan** | Developer ($49/mo, 10M credits, 50 RPS) |
| **Features Used** | Webhooks, RPC endpoints |
| **Backing** | Founders Fund, Haun Ventures, Solana founders |

### 5.2 AWS Services

| Service | Purpose | Devnet Cost | Mainnet Cost |
|---|---|---|---|
| API Gateway | Receive Helius webhooks | $0 | ~$3-5/mo |
| Lambda (x2) | Receiver + Processor | $0 | ~$8-20/mo |
| S3 | Raw transaction storage | $0 | ~$1-5/mo |
| SNS | Event fan-out | $0 | ~$0.50/mo |
| DynamoDB | Audit log, state | $0 | ~$5-25/mo |
| Secrets Manager | Solana keys for freeze | $0 | ~$0.50/mo |
| **Total AWS** | | **$0/mo** | **~$18-56/mo** |
| **Total (incl. Helius)** | | **~$0/mo** | **~$67-105/mo** |

### 5.3 Solana Wallet & Keys

- **Development keypair**: Generated locally via `solana-keygen`
- **Multisig wallet**: Created via Squads Protocol (2-of-3 signers)
- **Key storage**: AWS Secrets Manager (for Lambda access to freeze authority)

---

## 6. Technology Stack

### 6.1 Token Operations

| Tool | Purpose |
|---|---|
| `@solana/web3.js` | Solana SDK for JavaScript/TypeScript |
| `@solana/spl-token` | SPL Token operations (create, mint, freeze) |
| `@metaplex-foundation/mpl-token-metadata` | Token metadata |
| `@metaplex-foundation/umi` | Metaplex framework |
| Squads Protocol SDK | Multisig wallet management |
| Solana CLI (v3.1.10) | Keypair generation, airdrop (Devnet) |

### 6.2 Compliance Service

| Tool | Purpose |
|---|---|
| TypeScript / Node.js | Lambda runtime |
| AWS SDK v3 | S3, SNS, DynamoDB, Secrets Manager |
| Chainalysis API | Sanctions screening |
| AWS SAM or Serverless Framework | Infrastructure as Code |

---

## 7. Decision Log

| # | Decision | Alternatives Considered | Rationale |
|---|---|---|---|
| 1 | Utility token | Governance, meme, payment, reward | Multi-purpose ecosystem utility — covers fees, gating, staking, currency, tipping |
| 2 | Inflationary supply | Fixed, deflationary, hybrid | Enables ongoing staking rewards & ecosystem incentives without hard cap |
| 3 | 1B initial supply | 10M, 100M, 10B | Good balance of distribution breadth & per-token value |
| 4 | 6 decimals | 0, 9 | Matches USDC convention on Solana, good for micro-transactions |
| 5 | Multisig 2-of-3 | Single wallet, DAO, program-controlled | Secure without being overly complex for initial launch |
| 6 | SPL Token (not Token-2022) | Token-2022, Token-2022 + transfer hooks | Maximum exchange compatibility (BTSE, others). Trade-off: reactive compliance only |
| 7 | Freeze authority enabled | No freeze, Token-2022 transfer hooks | Best available compliance mechanism with SPL Token |
| 8 | Chainalysis Sanctions API | Elliptic, OFAC direct, open-source | Free, industry standard, recognized by exchanges and regulators |
| 9 | Helius Webhooks (not WebSocket) | Self-managed WebSocket + Fargate, polling | Fully serverless, no Fargate needed, lowest cost and complexity |
| 10 | Lambda → S3 → SNS → Lambda | Direct Lambda processing, SQS queue | Durable storage (S3 audit trail), decoupled processing, fan-out ready (SNS) |

---

## 8. Assumptions

1. Multisig wallet created via **Squads Protocol** (industry standard on Solana)
2. Token metadata stored off-chain via **Metaplex Token Metadata** standard
3. Compliance is **reactive** — sanctioned wallets frozen after detection, not blocked pre-transfer
4. Chainalysis Sanctions API access obtained via free request form
5. **Mocked sanctions data** used for Devnet testing
6. AWS account available with appropriate IAM permissions
7. Exchange listings, liquidity pools, staking, gating = **future phases**
8. Helius webhook reliability is acceptable (backed by SLA, S3 provides durability)

---

## 9. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Sanctioned user transfers before freeze | Compliance gap | Minimize detection-to-freeze latency; document as accepted risk for SPL Token |
| Helius webhook downtime | Missed transactions | S3 provides durable record; Helius has 99.99% uptime SLA |
| Chainalysis API downtime | Cannot check sanctions | Cache known sanctioned addresses in DynamoDB; alert on API failures |
| Multisig key compromise | Unauthorized minting/freezing | Hardware wallets for signers; key rotation procedures |
| Exchange rejects SPL Token listing | Cannot trade OSM | SPL Token is the most widely supported — lowest risk standard |

---

## 10. Implementation Plan

### Phase 1: Token Creation (Week 1) ✅ COMPLETE

- [x] Install Solana CLI & tools (v3.1.10)
- [x] Generate development keypair
- [x] Configure Solana CLI for Devnet
- [x] Get SOL for Devnet transactions (via Phantom airdrop)
- [x] Create OSM SPL Token (mint, 6 decimals)
- [x] Set up Metaplex metadata (name, symbol)
- [x] Mint 1B OSM to treasury wallet
- [x] Verify token on Solana Explorer

### Phase 2: Multisig Setup (Week 1-2)
- [ ] Generate 3 signer keypairs
- [ ] Create Squads multisig (2-of-3 threshold)
- [ ] Transfer mint authority to multisig
- [ ] Transfer freeze authority to multisig
- [ ] Test multisig minting flow
- [ ] Test multisig freeze flow

### Phase 3: Compliance Infrastructure (Week 2-3)
- [ ] Set up AWS infrastructure (SAM/Serverless)
- [ ] Create S3 bucket with lifecycle policy
- [ ] Create SNS topic
- [ ] Create DynamoDB tables (audit_log, sanctioned_addresses, frozen_accounts)
- [ ] Implement Lambda 1 (Receiver)
- [ ] Implement Lambda 2 (Processor)
- [ ] Set up S3 → SNS → Lambda trigger
- [ ] Request Chainalysis API access
- [ ] Implement Chainalysis integration (with mock for Devnet)
- [ ] Implement freeze execution logic
- [ ] Store Solana keys in AWS Secrets Manager

### Phase 4: Helius Integration (Week 3)
- [ ] Create Helius account (free tier)
- [ ] Set up Helius webhook for OSM token
- [ ] Deploy API Gateway endpoint
- [ ] Connect Helius webhook → API Gateway → Lambda 1
- [ ] End-to-end testing on Devnet

### Phase 5: Testing & Validation (Week 3-4)
- [ ] Test: Normal OSM transfer → logged correctly
- [ ] Test: "Sanctioned" address transfer → account frozen
- [ ] Test: Freeze/unfreeze flow via multisig
- [ ] Test: S3 audit trail completeness
- [ ] Test: SNS fan-out to Lambda 2
- [ ] Test: DynamoDB audit log accuracy
- [ ] Test: Chainalysis API failure handling
- [ ] Test: Helius webhook retry on Lambda failure
- [ ] Document all test results

### Future Phases (Not in Scope)
- Token allocation from treasury
- Staking program design & deployment
- Gated access program
- Liquidity pool setup (DEX)
- Exchange listing applications (BTSE, others)
- Mainnet deployment & security audit
- Token-2022 migration evaluation

