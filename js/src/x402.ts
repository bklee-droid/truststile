/**
 * Read x402 payment data. No signing here: TrustStile never touches keys.
 *
 * x402 v2: 402 + `PAYMENT-REQUIRED` -> client retries with `PAYMENT-SIGNATURE` -> `PAYMENT-RESPONSE`.
 * x402 v1: 402 JSON body with `accepts`, retry with `X-PAYMENT`, response header `X-PAYMENT-RESPONSE`.
 * Headers are base64 JSON. Amounts are in the token's smallest unit.
 */

/** Known stablecoins: "network|asset" -> decimals. Others use `extra.decimals` if the seller sends it. */
export const KNOWN_ASSETS: Record<string, number> = {
  "eip155:8453|0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": 6, // USDC Base
  "eip155:84532|0x036cbd53842c5426634e7929541ec2318f3dcf7e": 6, // USDC Base Sepolia
  "eip155:1|0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": 6, // USDC Ethereum
};
export const V1_NETWORKS: Record<string, string> = { base: "eip155:8453", "base-sepolia": "eip155:84532", ethereum: "eip155:1" };
export const SIG_HEADERS = ["payment-signature", "x-payment"];
export const RESP_HEADERS = ["payment-response", "x-payment-response"];

export interface Requirement {
  scheme: string;
  /** CAIP-2, e.g. eip155:8453 */
  network: string;
  payTo: string;
  asset: string;
  /** Human units (1.5 = 1.5 USDC); 0 when unknown. */
  amount: number;
  amountKnown: boolean;
  resource?: string;
  /** CAIP-10 id the Trust API understands. */
  target: string;
}

/** Exact decimal conversion of an atomic integer string (no float rounding before the final step). */
export function atomicToUnits(atomic: string | number | bigint, decimals: number): number {
  const a = BigInt(atomic);
  const base = 10n ** BigInt(decimals);
  return Number(a / base) + Number(a % base) / Number(base);
}

type Item = Record<string, unknown>;

export function requirementFrom(item: Item, resource?: string): Requirement {
  const raw = String(item.network ?? "");
  const network = V1_NETWORKS[raw] ?? raw;
  const payTo = String(item.payTo ?? "").toLowerCase();
  const asset = String(item.asset ?? "").toLowerCase();
  const atomic = (item.amount ?? item.maxAmountRequired) as string | number | undefined;
  const extra = (item.extra ?? {}) as Record<string, unknown>;
  let decimals: number | undefined = KNOWN_ASSETS[`${network}|${asset}`];
  if (decimals === undefined && typeof extra.decimals === "number") decimals = extra.decimals;
  let amount = 0;
  let amountKnown = false;
  if (atomic !== undefined && atomic !== null && decimals !== undefined && /^\d+$/.test(String(atomic))) {
    amount = atomicToUnits(String(atomic), decimals);
    amountKnown = true;
  }
  const res = (item.resource as string | undefined) ?? resource;
  return { scheme: String(item.scheme ?? ""), network, payTo, asset, amount, amountKnown, resource: res, target: `${network}:${payTo}` };
}

export function parsePaymentRequired(payload: unknown, url?: string): Requirement[] {
  if (!payload || typeof payload !== "object") return [];
  const p = payload as Item;
  const resource = (p.resource && typeof p.resource === "object" ? (p.resource as Item).url : undefined) as string | undefined;
  const accepts = Array.isArray(p.accepts) ? (p.accepts as Item[]) : [];
  return accepts.map((a) => requirementFrom(a, resource ?? url));
}

export function decodeB64Json(value: string): any {
  const raw = value.trim();
  const g = globalThis as any;
  const text = g.Buffer
    ? g.Buffer.from(raw, "base64").toString("utf8")
    : new TextDecoder().decode(Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)));
  return JSON.parse(text);
}

/** { success, transaction, network, payer } from a paid response, or null. */
export function settlementFrom(headers: Headers): Record<string, any> | null {
  for (const h of RESP_HEADERS) {
    const v = headers.get(h);
    if (v) {
      try {
        const d = decodeB64Json(v);
        const n = String(d.network ?? "");
        d.network = V1_NETWORKS[n] ?? n;
        return d;
      } catch {
        return null;
      }
    }
  }
  return null;
}
