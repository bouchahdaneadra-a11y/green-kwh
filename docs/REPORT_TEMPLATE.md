# 1. Cover
**Project:** Green kWh — tokenized renewable energy certificates
**Track / team:** B — Tokenization / B1
**Members and roles:** <name> (R1 Fabric operator) · <name> (R2 Hedera operator) · <name> (R3 Integrator & tester) · <name> (R4 Analyst & report lead)
**Repository:** <link>

# 2. Use case
A solar farm sells green-energy certificates to an industrial buyer. An independent issuing body creates a certificate only from verified meter data. Once the buyer claims (retires) a certificate it must never be counted again.
Several parties who do not fully trust each other (producer, issuing body / grid operator, buyer, auditors) need one shared record that none of them can silently edit. The main risk is **double counting**: the same kWh sold twice or claimed twice.

# 3. Architecture
*(insert one diagram)*
- Fabric: Org1 = solar producer (peer0.org1), Org2 = issuing body + grid operator (peer0.org2), one orderer (Raft), channel `mychannel`, chaincode `greenkwh`.
- Hedera: HTS token GKWH (fungible, 0 decimals, 1 unit = 1 kWh); treasury, supply key, KYC key, freeze key and admin key = the issuing body; HCS topic `0.0.<topic>` for anchors.
- Link script (outside both networks): after each Fabric transaction publishes `{fabricTxId, sha256(record)}` to the topic; `check` recomputes the hash from Fabric history and compares.

# 4. What we built
**Chaincode** (adapted from asset-transfer-basic): `RegisterParticipant`, `IssueCertificate`, `ListCertificate`, `TransferCertificate`, `RetireCertificate`, `ReadCertificate`, `GetAllCertificates`, `GetHistory`.
Certificate `{id, producer, periodStart, periodEnd, kWh, owner, status, meterDataHash, ...}`; lifecycle ISSUED → LISTED → TRANSFERRED → RETIRED (final).
**Business rules:** only Org2 issues (and registers participants); only the owner lists/transfers/retires; transfer only to a registered buyer; retiring burns the kWh and is final.
**Hedera transactions** (with HashScan links): token create `<link>`, associate `<link>`, KYC grant `<link>`, mint `<link>`, transfer `<link>`, burn `<link>`.
**How to run:** see README (`fabric-up.sh`, `fabric-demo.sh`, `npm run h:*`, `npm run link:demo`, `npm run check`).

# 5. One transaction, two ledgers — "Buyer retires 250 kWh"
**Fabric** (use your own IDs and screenshots)
1. *Propose*: client (User1@org1) sends `RetireCertificate` to peer0.org1 and peer0.org2. txId `<…>`
2. *Endorse*: each peer simulates the chaincode on its own copy of the state and signs the read/write set.
3. *Order*: the orderer puts the endorsed transaction in block `<N>`.
4. *Validate*: every peer checks the endorsement policy (both orgs) and MVCC versions.
5. *Commit*: block appended to the ledger, world state updated (status RETIRED). Time ≈ `<ms>`.

**Hedera**
1. *Submit*: SDK sends the signed transfer + burn to a node. txId `<…>`
2. *Gossip*: the node puts it in an event and gossips it (gossip about gossip).
3. *Consensus*: virtual voting fixes the order and the **consensus timestamp** `<…>`.
4. *State update*: balances change, total supply decreases by 250.
5. *Mirror node / HashScan*: record visible at `<link>`. Time ≈ `<ms>`.

# 6. Observation (track B): forbidden operations on both ledgers
| Operation | Fabric result | Hedera result |
|---|---|---|
| Transfer by a non-owner | `<error text>` | `INVALID_SIGNATURE` |
| Transfer to an account that is not registered / not KYC'd / not associated | `<error text>` | `ACCOUNT_KYC_NOT_GRANTED_FOR_TOKEN` / `TOKEN_NOT_ASSOCIATED_TO_ACCOUNT` |
| (optional) Mint without the supply key / Org1 issues | `<…>` | `INVALID_SIGNATURE` |
| (optional) Double claim | `already RETIRED` | `<…>` |

*Why:* on Fabric the rules are **our code** (chaincode checks the caller's X.509 identity and the registry). On Hedera they are enforced **natively by the network** through token keys (supply, KYC), association and signatures — no smart contract.

# 7. Fabric vs Hedera
| Criterion | Fabric (our observation) | Hedera (our observation) |
|---|---|---|
| Blockchain or not? How are transactions grouped and linked? | Blocks, each with the previous block hash | No blocks: hashgraph (DAG of events), consensus on event order |
| Governance and membership | Consortium Org1/Org2, permissioned, channel membership | Public network governed by a council; anyone can create an account |
| Identity | X.509 certificates / MSP (`Admin@org1…`) | Account IDs + keys (ECDSA) |
| Consensus and fault model | Raft (crash faults, n ≥ 2f+1) in test-network; SmartBFT possible | Asynchronous BFT (n ≥ 3f+1) |
| Finality and how long a transaction took | Final once committed; ≈ `<ms>` | Final at consensus; ≈ `<ms>` |
| Privacy: who can read your data | Only channel members | Everyone (public); only hashes on HCS |
| Where your business logic runs | In our chaincode (Node.js) | In the Token Service (native); no contract |
| Cost (infrastructure vs fees) | We run peers/orderer (Docker); no per-tx fee | No infrastructure; per-transaction fees in HBAR (`<value>`) |

# 8. References
Hyperledger Fabric docs; Hedera docs (HTS, HCS); I-REC / EnergyTag granular certificates; fabric-samples/asset-transfer-basic.
**AI tools used:** Claude (Anthropic) — helped write the first version of the chaincode and scripts; we ran, tested and can explain all of it.
