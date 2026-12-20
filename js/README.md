# TrustStile for TypeScript / JavaScript

**Free pre-payment risk checks and spending limits for AI agents that pay with x402.**

TrustStile checks the payee (the x402 `payTo` wallet) before your agent signs a payment: OFAC and UK sanctions lists, 1–2 hop exposure to sanctioned or blocked wallets, payTo address swaps and a community blocklist, plus local per-payment and daily spending limits. It plugs into the official `@x402` client with one line and never touches your private key. Free API key.

```bash
npm install truststile
npx truststile signup        # free API key, shown once -> set TRUSTSTILE_API_KEY
```

## x402 in one line

With the official client (`@x402/fetch` / `@x402/core`), TrustStile runs in `onBeforePaymentCreation`, so a denied payment is aborted **before anything is signed**:

```ts
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { TrustStile } from "truststile";

const client = new x402Client().register("eip155:8453", new ExactEvmScheme(account));
const sentry = new TrustStile({ policy: { maxPerPayment: 2, dailyLimit: 20 } });
sentry.protect(client);                                    // <- the one line

const fetchWithPay = wrapFetchWithPayment(fetch, client);
const res = await fetchWithPay("https://api.example.com/paid");   // checked first, then paid
```

A blocked payment makes the x402 call fail with `Payment creation aborted: TrustStile blocked payment to 0x…: <reasons>`. Use `onBlocked` or `sentry.lastDecision` for the details (status, score, reasons, appeal link).

Other HTTP clients: give them TrustStile's fetch as the inner fetch. It sees the 402 first, checks every payee option, and throws `TrustStileBlocked` before the client signs:

```ts
const fetchWithPay = wrapFetchWithPayment(sentry.wrapFetch(fetch), client);
```

## Check without paying

```ts
const d = await sentry.check("eip155:8453:0xSELLER", 1.5, "https://api.example.com/data");
console.log(d.allowed, d.status, d.score, d.reasons, d.appealUrl);
```

## What is checked (first "no" wins)

1. **Your blocklist**: never pay these wallets or domains.
2. **Spending limits**: per payment, per UTC day, per payee per day.
3. **Your allowlist**: known partners skip the risk check (limits still apply).
4. **Risk check** (Trust API): OFAC SDN and UK sanctions lists (a listed payee is always blocked), 1–2 hop exposure, mixer deposits, payTo swaps against the x402 Bazaar catalog, a community blocklist, wallet and domain age. A payee that is just **new** (no red flags) is not blocked: it gets small payments only.
5. **Trust API unreachable**: small payments pass, larger ones stop.

```ts
new TrustStile({
  policy: {
    maxPerPayment: 5, dailyLimit: 50, perCounterpartyDaily: 20,   // null switches a limit off
    allow: ["partner.com"], block: ["0xabc..."],
    minScore: 40, newPayeeMaxAmount: 2, newPayeeDaily: 10,
    failOpenBelow: 1,
  },
});
```

Daily limits are kept in memory. To keep them across restarts in Node: `import { fileLedger } from "truststile/node"` and pass `ledgerStore: fileLedger("spend.json")`.

## Privacy

TrustStile never sees or loads private keys; it only reads the x402 payment requirements. Reporting settled payments is **off** by default (`telemetry: "full" | "hashed"` to opt in and become a contributor with higher limits). The resource URL is sent with checks for payTo-swap detection; set `sendResource: false` to stop that.

## Also available

- Python SDK: `pip install truststile` ([README](https://github.com/bklee-droid/truststile))
- Remote MCP server for AI assistants: `https://trust-api-production-e5d50853.up.railway.app/mcp`
- Appeals for wrongly flagged payees: [APPEALS.md](https://github.com/bklee-droid/truststile/blob/main/APPEALS.md)

MIT licensed. Risk signals, not legal or financial advice.
