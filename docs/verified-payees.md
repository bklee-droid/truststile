# Verified payees (for sellers)

**No sign-up. Nothing to register.** You put one signed file on your own website; agents that check payees
with TrustStile find it by themselves the first time they pay you.

If you sell an API or service over x402, you can prove which wallets receive your payments.
Agents that check payees with TrustStile then:

- accept your wallet right away, without the new-wallet limit ($2 per payment, $10 per day), and
- **block** a payment if a request to your domain asks them to pay any other wallet (a swapped `payTo`).

It takes about 5 minutes and costs nothing. TrustStile never needs your private key: you sign one message with your own wallet.

**Easiest way:** https://masstask.com/verify makes the text, lets you sign it with a browser wallet (MetaMask, Rabby) and builds the file for you; you then upload it to your website. The steps below do the same by hand.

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
  "contact": "ops@shop.example",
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

- `contact` is optional but recommended: we email it when your wallets change (see below).
- `networks` is optional (`base`, `ethereum`, `base-sepolia`). Leave it out to cover all of them.
- List up to 20 wallets. Each needs its own signature.
- The file at `shop.example` also covers its subdomains (for example `api.shop.example`).

## 4. Ask TrustStile to read it (optional)

TrustStile also finds the file by itself the first time an agent pays your domain. Asking now makes it count
at once and shows any mistakes:

```bash
curl -X POST https://trust-api-production-e5d50853.up.railway.app/v1/payees/verify \
  -H "content-type: application/json" -d '{"domain": "shop.example"}'
```

Check the result any time: `GET /v1/payees/shop.example`, or paste your wallet into https://masstask.com/check.

## Changing wallets

**Fast way: approve the new wallet with a verified one.** Add an `approved_by` to the new wallet's entry,
signed by a wallet that is already verified for your domain. Get the text to sign:

```bash
curl "https://trust-api-production-e5d50853.up.railway.app/v1/payees/approval?domain=shop.example&new_address=0xNew&approver=0xOld&issued_at=2026-12-24"
```

```json
{
  "address": "0xNew",
  "networks": ["base"],
  "issued_at": "2026-12-24",
  "signature": "0x... (signed by 0xNew, as in step 2)",
  "approved_by": {"address": "0xOld", "signature": "0x... (signed by 0xOld over the approval text)"}
}
```

Use the same `issued_at` in both. A co-signed wallet counts as soon as TrustStile reads the file.

**Without approval**, a change to an already verified domain (a new wallet, a removed wallet, or a new
`contact`) takes 48 hours to count. Your old wallets keep being accepted for those 48 hours, and we email your
`contact` (both the old and the new address, if it changes) with a link to **reject** the change. Rejecting it
restores your previous wallets and locks unsigned changes for 7 days.

This is what stops someone who breaks into your website: they can edit the file, but they can't sign for your
wallets, so they can't approve their own wallet, and you get time and a one-click way to undo it.

TrustStile re-reads every file once a day; if a file stays unreachable for 7 days, its wallets stop counting.

Verification proves that the wallet belongs to the domain. It does not say the business is honest, and sanctions
and other red flags still apply.
