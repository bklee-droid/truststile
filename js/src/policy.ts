/**
 * Local guardrails: they work with no server at all.
 * All amounts are in USD-stablecoin units (1.0 = 1 USDC). `null` switches a limit off.
 */
export interface Policy {
  /** One payment may not exceed this (default 5). */
  maxPerPayment?: number | null;
  /** All payments per UTC day (default 50). */
  dailyLimit?: number | null;
  /** Payments to one wallet per UTC day (default 20). */
  perCounterpartyDaily?: number | null;
  /** Wallets/domains always trusted: the risk check is skipped, limits still apply. */
  allow?: Iterable<string>;
  /** Never pay these wallets/domains. */
  block?: Iterable<string>;
  /** Below this Trust API score, deny (default 40). */
  minScore?: number;
  /** Deny these statuses (default BLOCKLISTED and HIGH_RISK). */
  denyStatuses?: Iterable<string>;
  /** New payees with no red flags: max per payment (default 2). */
  newPayeeMaxAmount?: number;
  /** New payees with no red flags: max per payee per UTC day (default 10). */
  newPayeeDaily?: number;
  /** Send the x402 resource URL with risk checks (default true; enables payTo-swap detection). */
  sendResource?: boolean;
  /** If the Trust API can't be reached, allow payments below this; deny larger ones (default 1). */
  failOpenBelow?: number;
  /** Pay in assets whose amount TrustStile can't read (default false: such payments are denied). */
  allowUnknownAmounts?: boolean;
}

export interface ResolvedPolicy {
  maxPerPayment: number | null;
  dailyLimit: number | null;
  perCounterpartyDaily: number | null;
  allow: Set<string>;
  block: Set<string>;
  minScore: number;
  denyStatuses: Set<string>;
  newPayeeMaxAmount: number;
  newPayeeDaily: number;
  sendResource: boolean;
  failOpenBelow: number;
  allowUnknownAmounts: boolean;
}

/** Lowercase; CAIP-10 (eip155:8453:0xabc) -> bare address. */
export function norm(x: string): string {
  let v = x.trim().toLowerCase();
  if (v.startsWith("eip155:") && v.split(":").length === 3) v = v.split(":")[2];
  return v;
}

const pick = <T>(v: T | undefined, d: T): T => (v === undefined ? d : v);

export function resolvePolicy(p: Policy = {}): ResolvedPolicy {
  return {
    maxPerPayment: pick(p.maxPerPayment, 5),
    dailyLimit: pick(p.dailyLimit, 50),
    perCounterpartyDaily: pick(p.perCounterpartyDaily, 20),
    allow: new Set([...(p.allow ?? [])].map(norm)),
    block: new Set([...(p.block ?? [])].map(norm)),
    minScore: pick(p.minScore, 40),
    denyStatuses: new Set(p.denyStatuses ?? ["BLOCKLISTED", "HIGH_RISK"]),
    newPayeeMaxAmount: pick(p.newPayeeMaxAmount, 2),
    newPayeeDaily: pick(p.newPayeeDaily, 10),
    sendResource: pick(p.sendResource, true),
    failOpenBelow: pick(p.failOpenBelow, 1),
    allowUnknownAmounts: pick(p.allowUnknownAmounts, false),
  };
}
