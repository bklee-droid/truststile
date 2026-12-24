# Verified payees (for sellers)

If you sell an API or service over x402, you can prove which wallets receive your payments.
Agents that check payees with TrustStile then:

- accept your wallet right away, without the new-wallet limit ($2 per payment, $10 per day), and
- **block** a payment if a request to your domain asks them to pay any other wallet (a swapped `payTo`).

It takes about 5 minutes and costs nothing. TrustStile never needs your private key: you sign one message with your own wallet.

## 1. Get the text to sign

```bash
curl "https://trust-api-production-e5d50853.up.railway.app/v1/payees/message?domain=shop.example&address=0xYourWallet"
```

The `message` looks like this (use the exact text, line breaks included):

```
x402 payee verification
Domain: shop.example
Wallet: 0xyourwallet
Issued: 2026-12-24
This wallet receives x402 payments for this domain.
```

## 2. Sign it with the wallet (EIP-191 `personal_sign`)

TypeScript (viem):

```ts
import { privateKeyToAccount } from "viem/accounts";
const account = privateKeyToAccount(process.env.PAYOUT_KEY as `0x${string}`);
const signature = await account.signMessage({ message });   // message from step 1
```

Python (eth-account):

```python
from eth_account import Account
from eth_account.messages import encode_defunct
signature = Account.sign_message(encode_defunct(text=message), private_key).signature.hex()
```

Any wallet that can sign a message works (MetaMask, Rabby, `cast wallet sign`). Smart-contract wallets
(EIP-1271) are not supported yet: use the plain (EOA) wallet that receives the payments.

## 3. Publish the file

Serve this at `https://shop.example/.well-known/x402-payees.json` (HTTP 200, no redirect, under 64 KB):

```json
{
  "version": 1,
  "domain": "shop.example",
  "payees": [
    {
      "address": "0xYourWallet",
      "networks": ["base"],
      "issued_at": "2026-12-24",
      "signature": "0x..."
    }
  ]
}
```

- `networks` is optional (`base`, `ethereum`, `base-sepolia`). Leave it out to cover all of them.
- List up to 20 wallets. Each needs its own signature.
- The file at `shop.example` also covers its subdomains (for example `api.shop.example`).

## 4. Ask TrustStile to read it

```bash
curl -X POST https://trust-api-production-e5d50853.up.railway.app/v1/payees/verify \
  -H "content-type: application/json" -d '{"domain": "shop.example"}'
```

Check the result any time: `GET /v1/payees/shop.example`, or paste your wallet into https://masstask.com/check.

## Changing wallets

Update the file and call `/verify` again. For safety, **changes to an already verified domain take 48 hours
to count**, and a removed wallet keeps being accepted for those 48 hours. This stops someone who breaks into
your website from switching your payout wallet instantly. TrustStile re-reads every file once a day; if a file
stays unreachable for 7 days, its wallets stop counting.

Verification proves that the wallet belongs to the domain. It does not say the business is honest, and sanctions
and other red flags still apply.
