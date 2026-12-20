/**
 * TrustStile: guardrails in front of an AI agent's x402 payments.
 *
 *   const sentry = new TrustStile({ policy: { dailyLimit: 20 } });
 *   sentry.protect(x402client);                    // official @x402 client: checked before anything is signed
 *   // or: wrapFetchWithPayment(sentry.wrapFetch(fetch), x402client)
 *
 * Order of checks (first "no" wins):
 *   1. your blocklist          4. Trust API risk (score, status, anomalies)
 *   2. spending limits         5. API down? small payments pass, big ones stop
 *   3. your allowlist (skips 4)
 */
import { DEFAULT_URL, FetchLike, TrustApi } from "./api.js";
import { Ledger, LedgerStore } from "./ledger.js";
import { norm, Policy, resolvePolicy, ResolvedPolicy } from "./policy.js";
import { atomicToUnits, KNOWN_ASSETS, parsePaymentRequired, decodeB64Json, Requirement, requirementFrom, settlementFrom, SIG_HEADERS, V1_NETWORKS } from "./x402.js";

export const VERSION = "0.1.0";
const CAIP_TO_CHAIN: Record<string, string> = { "eip155:8453": "base", "eip155:84532": "base-sepolia", "eip155:1": "ethereum" };
const BUCKETS: [number, string][] = [[1, "<1"], [10, "1-10"], [100, "10-100"], [1000, "100-1k"], [10_000, "1k-10k"]];

export type DecisionSource = "blocklist" | "limits" | "allowlist" | "trust_api" | "new_payee" | "fail_open" | "fail_closed" | "local_only" | "unknown_amount";

export interface Decision {
  allowed: boolean;
  target: string;
  amount: number;
  source: DecisionSource;
  reasons: string[];
  score?: number | null;
  status?: string | null;
  raw?: any;
  /** Where a wrongly flagged payee can appeal. */
  appealUrl?: string | null;
}

export class TrustStileBlocked extends Error {
  constructor(public decision: Decision) {
    super(`TrustStile blocked payment to ${decision.target}: ${decision.reasons.join("; ")}` + (decision.appealUrl ? ` (payee can appeal: ${decision.appealUrl})` : ""));
    this.name = "TrustStileBlocked";
  }
}

export interface TrustStileOptions {
  /** Free key: `npx truststile signup`. Defaults to env TRUSTSTILE_API_KEY. Without a key the check runs anonymously (rate limited). */
  apiKey?: string;
  /** Trust API URL; `null` = local guardrails only (no risk check). */
  baseUrl?: string | null;
  policy?: Policy;
  /** Opt-in reports of settled payments: "full" (verifiable on-chain), "hashed" (pseudonymous) or "off" (default). */
  telemetry?: "off" | "full" | "hashed";
  /** Share your blocklist additions with the community blocklist (needs an API key). Default true. */
  shareBlocklist?: boolean;
  ledgerStore?: LedgerStore;
  /** Custom fetch for the Trust API (tests, proxies). */
  fetch?: FetchLike;
  /** Called on every blocked payment (the x402 hook can only return a reason string). */
  onBlocked?: (d: Decision) => void;
}

const env = (k: string): string | undefined => (globalThis as any).process?.env?.[k] || undefined;

export function amountBucket(v: number): string {
  return BUCKETS.find(([lim]) => v < lim)?.[1] ?? "10k+";
}

/** Same rule as the server: pseudonymous, NOT anonymous (public addresses can be enumerated). */
export async function subjectHash(chain: string | null | undefined, address: string): Promise<string> {
  const data = new TextEncoder().encode(`trustapi/v1|${chain ?? ""}|${address.trim().toLowerCase()}`);
  let subtle = (globalThis as any).crypto?.subtle;
  if (!subtle) subtle = (await import("node:crypto" as string)).webcrypto.subtle;
  const buf = await subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function domainOf(resource?: string | null): string | null {
  if (!resource) return null;
  try {
    const host = new URL(resource.includes("://") ? resource : `https://${resource}`).hostname.toLowerCase();
    const parts = host.split(".");
    return parts.length >= 2 ? parts.slice(-2).join(".") : host || null;
  } catch {
    return null;
  }
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return (input as Request).url;
}

/** Minimal shape of the official `x402Client` (from @x402/core / @x402/fetch), so this package needs no runtime dependency. */
export interface X402ClientLike {
  onBeforePaymentCreation(hook: (ctx: any) => Promise<void | { abort: true; reason: string }>): unknown;
  onPaymentResponse?(hook: (ctx: any) => Promise<void | { recovered: true }>): unknown;
}

export class TrustStile {
  readonly policy: ResolvedPolicy;
  readonly api: TrustApi | null;
  readonly ledger: Ledger;
  lastDecision: Decision | null = null;
  lastError: string | null = null;
  lastReport: any = null;
  private apiKey?: string;
  private telemetry: "off" | "full" | "hashed";
  private shareBlocklist: boolean;
  private onBlocked?: (d: Decision) => void;
  private pending = new Map<string, Requirement[]>();
  private tasks = new Set<Promise<unknown>>();

  constructor(opts: TrustStileOptions = {}) {
    this.apiKey = opts.apiKey ?? env("TRUSTSTILE_API_KEY") ?? env("PAYSENTRY_API_KEY");
    const base = opts.baseUrl === null ? null : opts.baseUrl ?? env("TRUSTSTILE_API_URL") ?? DEFAULT_URL;
    this.policy = resolvePolicy(opts.policy);
    this.api = base ? new TrustApi(this.apiKey, base, opts.fetch) : null;
    this.ledger = new Ledger(opts.ledgerStore);
    this.telemetry = opts.telemetry ?? "off";
    this.shareBlocklist = opts.shareBlocklist ?? true;
    this.onBlocked = opts.onBlocked;
  }

  // ------------------------------------------------------------------ checks
  /** Decide whether to pay `amount` (USD) to `target` (0x wallet, CAIP-10, or domain). Never throws. */
  async check(target: string, amount = 0, resource?: string | null): Promise<Decision> {
    const t = norm(target);
    const addr = t.split(":").pop() as string;
    const dom = domainOf(resource);
    const p = this.policy;
    amount = Number(amount) || 0;

    const hit = [t, addr, dom].find((x) => x && p.block.has(x));
    if (hit) return { allowed: false, target: t, amount, source: "blocklist", reasons: [`${hit} is on your blocklist`] };

    const why: string[] = [];
    const today = this.ledger.spentToday();
    if (p.maxPerPayment !== null && amount > p.maxPerPayment) why.push(`amount ${amount} exceeds maxPerPayment ${p.maxPerPayment}`);
    if (p.dailyLimit !== null && today + amount > p.dailyLimit) why.push(`dailyLimit ${p.dailyLimit} would be exceeded (spent today ${today.toFixed(2)})`);
    if (p.perCounterpartyDaily !== null && this.ledger.spentToday(addr) + amount > p.perCounterpartyDaily)
      why.push(`perCounterpartyDaily ${p.perCounterpartyDaily} would be exceeded for ${addr}`);
    if (why.length) return { allowed: false, target: t, amount, source: "limits", reasons: why };

    if ([t, addr, dom].some((x) => x && p.allow.has(x))) return { allowed: true, target: t, amount, source: "allowlist", reasons: ["on your allowlist"] };

    if (!this.api) return { allowed: true, target: t, amount, source: "local_only", reasons: ["no Trust API configured: limits only"] };
    let r: any;
    try {
      r = await this.api.score(t, p.sendResource && resource ? resource : undefined);
    } catch (e: any) {
      this.lastError = `${e?.name ?? "Error"}: ${e?.message ?? e}`.slice(0, 200);
      if (amount < p.failOpenBelow) return { allowed: true, target: t, amount, source: "fail_open", reasons: [`risk check unavailable; small amount allowed (${this.lastError})`] };
      return { allowed: false, target: t, amount, source: "fail_closed", reasons: [`risk check unavailable; amount too large to risk (${this.lastError})`] };
    }

    const ts = r.trust_score ?? {};
    const score: number | null = ts.score ?? null;
    const status: string | null = r.overall_status ?? null;
    const reasons: string[] = (ts.reasons ?? []).filter((x: any) => (x.delta ?? 0) < 0 || "cap" in x).map((x: any) => x.reason ?? "");
    const anomaly = Boolean(ts.signals?.anomaly_payto_changed);
    let deny: string[] = [];
    if (status && p.denyStatuses.has(status)) deny.push(`status ${status}`);
    if (score !== null && score < p.minScore) deny.push(`score ${score} < minScore ${p.minScore}`);
    if (anomaly) deny.push("payee wallet differs from the one this service normally uses");

    // New payee, no red flags: small payments instead of a hard block.
    const newPayee = r.new_payee ?? status === "UNKNOWN";
    if ((deny.length || status === "UNKNOWN") && newPayee && status !== "BLOCKLISTED" && !(r.hard_flags ?? []).length && !anomaly) {
      const spent = this.ledger.spentToday(addr);
      const lim = `${p.newPayeeMaxAmount} each, ${p.newPayeeDaily}/day; spent today ${spent}`;
      if (amount <= p.newPayeeMaxAmount && spent + amount <= p.newPayeeDaily)
        return { allowed: true, target: t, amount, source: "new_payee", reasons: [`new payee: small payments only (up to ${lim})`, ...reasons], score, status, raw: r, appealUrl: r.appeal_url };
      deny = [`new payee: ${amount} is over the new-payee limit (${lim})`];
    }
    return { allowed: deny.length === 0, target: t, amount, source: "trust_api", reasons: [...deny, ...reasons], score, status, raw: r, appealUrl: r.appeal_url };
  }

  /** Like check(), but throws TrustStileBlocked when not allowed. */
  async guard(target: string, amount = 0, resource?: string | null): Promise<Decision> {
    const d = await this.check(target, amount, resource);
    if (!d.allowed) throw new TrustStileBlocked(d);
    return d;
  }

  private async checkRequirement(req: Requirement): Promise<Decision> {
    if (!req.amountKnown && !this.policy.allowUnknownAmounts)
      return { allowed: false, target: req.target, amount: 0, source: "unknown_amount",
        reasons: [`can't read the amount for asset ${req.asset} on ${req.network}; set policy.allowUnknownAmounts to pay anyway`] };
    return this.check(req.target, req.amount, req.resource);
  }

  // --------------------------------------------------------- x402 integration
  /**
   * Official x402 client (`x402Client` from @x402/core or @x402/fetch): the payee is checked in
   * `onBeforePaymentCreation`, so a denied payment is aborted BEFORE anything is signed.
   * Settled payments are recorded against your limits (and reported if telemetry is on).
   */
  protect<C extends X402ClientLike>(client: C): C {
    client.onBeforePaymentCreation(async (ctx: any) => {
      const req = requirementFrom(ctx.selectedRequirements ?? {}, ctx.paymentRequired?.resource?.url);
      const d = await this.checkRequirement(req);
      this.lastDecision = d;
      if (!d.allowed) {
        this.onBlocked?.(d);
        return { abort: true, reason: new TrustStileBlocked(d).message };
      }
    });
    client.onPaymentResponse?.(async (ctx: any) => {
      const st = ctx.settleResponse;
      if (!st || st.success === false || !ctx.requirements) return;
      const req = requirementFrom(ctx.requirements, ctx.paymentRequired?.resource?.url ?? ctx.paymentPayload?.resource?.url);
      let amount = req.amount;
      const dec = KNOWN_ASSETS[`${req.network}|${req.asset}`];
      if (st.amount && dec !== undefined && /^\d+$/.test(String(st.amount))) amount = atomicToUnits(String(st.amount), dec);
      this.recordPayment(req.payTo, amount, st.transaction, req.resource);
      this.report({ network: req.network, txHash: st.transaction, buyer: st.payer, seller: req.payTo, amount, outcome: "SUCCESS", resource: req.resource });
    });
    return client;
  }

  /**
   * For any x402 HTTP client: give it this fetch as its inner fetch, e.g.
   * `wrapFetchWithPayment(sentry.wrapFetch(fetch), client)`. TrustStile sees the 402 first, checks every
   * payee option, and throws TrustStileBlocked before the client signs. If any option is denied, the
   * whole request stops (money first).
   */
  wrapFetch(inner: typeof fetch = globalThis.fetch): typeof fetch {
    const wrapped = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers ?? (typeof input === "object" && "headers" in input ? (input as Request).headers : undefined));
      const paid = SIG_HEADERS.some((h) => headers.has(h));
      const url = urlOf(input);
      const resp = await inner(input as any, init);
      if (resp.status === 402 && !paid) {
        let reqs: Requirement[] = [];
        const h = resp.headers.get("payment-required");
        try {
          reqs = h ? parsePaymentRequired(decodeB64Json(h), url) : parsePaymentRequired(await resp.clone().json(), url);
        } catch {
          reqs = [];
        }
        for (const r of reqs) {
          const d = await this.checkRequirement(r);
          this.lastDecision = d;
          if (!d.allowed) {
            this.onBlocked?.(d);
            throw new TrustStileBlocked(d);
          }
        }
        this.pending.set(url, reqs);
        return resp;
      }
      if (paid) {
        const st = settlementFrom(resp.headers);
        const reqs = this.pending.get(url) ?? [];
        this.pending.delete(url);
        if (st && st.success !== false) {
          const payee = reqs.find((r) => r.network === st.network) ?? reqs[0];
          if (payee) {
            this.recordPayment(payee.payTo, payee.amount, st.transaction, payee.resource);
            this.report({ network: payee.network, txHash: st.transaction, buyer: st.payer, seller: payee.payTo, amount: payee.amount,
              outcome: resp.status < 400 ? "SUCCESS" : "FAILED", resource: payee.resource });
          }
        }
      }
      return resp;
    };
    return wrapped as typeof fetch;
  }

  // --------------------------------------------------------------- after paying
  recordPayment(payTo: string, amount: number, tx?: string | null, resource?: string | null): void {
    this.ledger.add(norm(payTo).split(":").pop() as string, amount, tx, resource);
  }

  /** Send the deal result in the background (never blocks or breaks a payment). */
  report(r: { network: string; txHash?: string | null; buyer?: string | null; seller: string; amount: number; outcome?: "SUCCESS" | "FAILED" | "DISPUTED"; resource?: string | null }): void {
    if (this.telemetry === "off" || !this.api || !this.apiKey) return;
    const chain = CAIP_TO_CHAIN[r.network] ?? V1_NETWORKS[r.network] ?? r.network;
    const outcome = r.outcome ?? "SUCCESS";
    const sdk = `truststile-js/${VERSION}`;
    const job = (async () => {
      let body: Record<string, unknown>;
      if (this.telemetry === "hashed") {
        body = { chain, privacy: "hashed", outcome, protocol: "x402", sdk, seller_hash: await subjectHash(chain, r.seller), amount_bucket: amountBucket(r.amount) };
        if (r.buyer) body.buyer_hash = await subjectHash(chain, r.buyer);
      } else {
        if (!r.buyer || (outcome === "SUCCESS" && !r.txHash)) return;
        body = { chain, outcome, protocol: "x402", sdk, tx_hash: r.txHash, buyer: r.buyer, seller: r.seller, amount: r.amount, resource: r.resource ?? null };
      }
      try {
        this.lastReport = await this.api!.report(body);
      } catch (e: any) {
        this.lastError = `report failed: ${e?.message ?? e}`.slice(0, 300);
      }
    })();
    this.tasks.add(job);
    job.finally(() => this.tasks.delete(job));
  }

  // ------------------------------------------------------------------ blocklist
  async block(target: string, reason?: string, related: string[] = []): Promise<void> {
    this.policy.block.add(norm(target));
    if (this.shareBlocklist && this.api && this.apiKey) {
      try {
        await this.api.blockSignal(target, "add", reason, related);
      } catch (e: any) {
        this.lastError = `block share failed: ${e?.message ?? e}`;
      }
    }
  }

  async unblock(target: string): Promise<void> {
    this.policy.block.delete(norm(target));
    if (this.shareBlocklist && this.api && this.apiKey) {
      try {
        await this.api.blockSignal(target, "remove", null, []);
      } catch (e: any) {
        this.lastError = `unblock share failed: ${e?.message ?? e}`;
      }
    }
  }

  /** Tier, quota and contribution status from the Trust API. */
  async status(): Promise<any> {
    return this.api && this.apiKey ? this.api.me() : { tier: "local_only" };
  }

  /** Wait for background reports (call before your program exits). */
  async flush(): Promise<void> {
    await Promise.allSettled([...this.tasks]);
  }
}
