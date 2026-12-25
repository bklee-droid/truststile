# Signed check receipts

Every TrustStile check can come with a small **receipt signed by TrustStile**. It records which
wallet your agent checked, for which resource, what the verdict was, and when. Keep it next to the
payment. Later (an audit, a dispute, a wrong payment) anyone can verify that the check really happened
and what it said, without having to trust your agent's own logs.

Receipts are tamper-evident: change one character and the signature no longer matches.
They are a record of the check, not legal proof and not a guarantee about the payee.

## Where you get one

- REST: `GET /v1/score?target=0x..&resource=<url>&amount_usd=3` returns `receipt` (turn off with `receipt=false`).
- MCP: `check_payee` returns `receipt` in `structuredContent`.

```json
{
  "payload": {
    "v": "tsr1",
    "id": "5b0c...e1",
    "issued_at": "2026-12-25T14:03:11Z",
    "signer": "0x...",
    "kind": "check_payee",
    "target": "0xpayto...",
    "chain": "base",
    "resource_sha256": "9f2c...",
    "amount_usd": 3,
    "status": "CAUTION",
    "score": 62,
    "decision": "pay_with_care",
    "hard_flags": [],
    "new_payee": false,
    "model": "rules-0.3",
    "cached": false
  },
  "sig": "0x..."
}
```

The resource URL is stored only as a SHA-256 hash, so you can share a receipt without exposing the URL.
Whoever knows the URL can show it matches. `decision` is TrustStile's default policy for that check.

## Verify a receipt

Shortcut: `POST /v1/receipts/verify` with `{"receipt": {...}}`.

Without any server (recommended for audits):

1. Get the published signer addresses: `GET /v1/receipts/signer` (`trusted`).
2. Build the message: `"TrustStile receipt v1\n"` + the payload as canonical JSON
   (keys sorted, separators `,` and `:`, no spaces, UTF-8).
3. Recover the EIP-191 (personal_sign) signer from `sig`. It must equal `payload.signer` and be in `trusted`.

```python
import json
from eth_account import Account
from eth_account.messages import encode_defunct

def verify(receipt, trusted):
    p = receipt["payload"]
    msg = "TrustStile receipt v1\n" + json.dumps(p, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    who = Account.recover_message(encode_defunct(text=msg), signature=receipt["sig"]).lower()
    return who == p["signer"].lower() and who in [a.lower() for a in trusted]
```

When TrustStile rotates its key, old addresses stay in `trusted`, so old receipts keep verifying.

## What comes next

Linking the receipt to the payment's transaction hash in a local, hash-chained log is planned
(see [roadmap](roadmap.md)).
