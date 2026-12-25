# Roadmap

TrustStile is the first piece of a simple idea: an agent that pays should be able to show its work.

1. **Before the payment (TrustStile, live):** check the `payTo` wallet before the agent signs.
2. **After the payment (ProofLog, planned):** keep a record that the payment followed the rules.

## ProofLog: proof after the payment

When an agent pays on its own and something goes wrong (a wrong payment, a dispute, an audit),
the owner needs to show what happened: which request the agent answered, what the check said,
how much it sent, to which wallet, and when. ProofLog is that record.

### Stage 0: signed check receipts - done
Each check returns a receipt signed by TrustStile ([docs](receipts.md)). The agent can prove it checked
the payee and what the verdict was, without anyone trusting the agent's own logs.

### Stage 1: payment log in the SDKs - planned
- After paying, the SDK stores the receipt together with the payment's transaction hash
  (from the x402 payment response), the amount and token.
- Local first: a JSONL or SQLite file on the agent's machine. Payment records are not sent to TrustStile.
- Each entry includes the hash of the previous one (a hash chain), so a changed or deleted entry shows.
- `truststile verify-log` checks the chain, every receipt signature, and optionally each transaction on-chain.
- Option to keep only a hash of the URL.

### Stage 2: anchoring - later
- Periodically publish the latest chain hash (to TrustStile or on-chain), so a log cannot be quietly
  rewritten from the start.
- ProofLog as its own small package and page if people use stage 1.

### Words we use carefully
- "Tamper-evident", not "tamper-proof": a local log can be rewritten, but not without it showing.
- "A record for audits and disputes", not "legal proof".

## Other ideas
- Monthly x402 payee risk report.
- Integrations with agent frameworks.
- EIP-1271 (smart-contract wallet) signatures for verified payees.
