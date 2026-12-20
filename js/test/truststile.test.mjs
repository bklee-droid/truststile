import { test } from "node:test";
import assert from "node:assert/strict";
import { TrustStile, TrustStileBlocked, atomicToUnits, parsePaymentRequired } from "../dist/esm/index.js";
import { x402Client } from "@x402/core/client";

const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const GOOD = "0x" + "0d".repeat(20);
const BAD = "0x" + "bd".repeat(20);
const NEW = "0x" + "e1".repeat(20);

// Fake Trust API: answers like the real /v1/score
function fakeApi(calls = []) {
  return async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (u.pathname === "/v1/telemetry/deal-log") return Response.json({ accepted: true, verified: true });
    const t = u.searchParams.get("target") ?? "";
    const body = t.endsWith(BAD)
      ? { overall_status: "BLOCKLISTED", new_payee: false, hard_flags: ["listed on OFAC SDN"], appeal_url: "https://appeal",
          trust_score: { score: 0, reasons: [{ cap: 0, reason: "listed on the U.S. OFAC SDN sanctions list" }], signals: {} } }
      : t.endsWith(NEW)
      ? { overall_status: "HIGH_RISK", new_payee: true, hard_flags: [], trust_score: { score: 35, reasons: [{ delta: -15, reason: "wallet has no on-chain history" }], signals: {} } }
      : { overall_status: "TRUSTED", new_payee: false, hard_flags: [], trust_score: { score: 88, reasons: [], signals: {} } };
    return Response.json(body);
  };
}

const req = (payTo, usdc, extra = {}) => ({ scheme: "exact", network: "eip155:8453", asset: USDC, amount: String(Math.round(usdc * 1e6)), payTo, maxTimeoutSeconds: 60, extra, ...extra.over });
const paymentRequired = (payTo, usdc) => ({ x402Version: 2, resource: { url: "https://api.shop.com/data" }, accepts: [req(payTo, usdc)] });

test("amounts convert exactly", () => {
  assert.equal(atomicToUnits("1500000", 6), 1.5);
  assert.equal(atomicToUnits("1", 6), 0.000001);
  const [r] = parsePaymentRequired(paymentRequired(GOOD, 2.25));
  assert.equal(r.amount, 2.25);
  assert.equal(r.target, `eip155:8453:${GOOD}`);
  assert.equal(r.resource, "https://api.shop.com/data");
});

test("check: blocklist, limits, allowlist, risk, new payee", async () => {
  const s = new TrustStile({ fetch: fakeApi(), policy: { block: [BAD], allow: ["shop.com"], maxPerPayment: 5 } });
  assert.equal((await s.check(BAD, 1)).source, "blocklist");
  assert.equal((await s.check(GOOD, 9)).source, "limits");
  assert.equal((await s.check(NEW, 1, "https://api.shop.com/x")).source, "allowlist");
  const t = new TrustStile({ fetch: fakeApi() });
  const ok = await t.check(`eip155:8453:${GOOD}`, 1);
  assert.equal(ok.allowed, true); assert.equal(ok.status, "TRUSTED");
  const bad = await t.check(BAD, 0.1);
  assert.equal(bad.allowed, false); assert.equal(bad.appealUrl, "https://appeal");
  assert.ok(bad.reasons.some((x) => x.includes("OFAC")));
  const small = await t.check(NEW, 1.5);
  assert.equal(small.allowed, true); assert.equal(small.source, "new_payee");
  const big = await t.check(NEW, 3);
  assert.equal(big.allowed, false); assert.match(big.reasons[0], /new-payee limit/);
  await assert.rejects(t.guard(BAD, 1), TrustStileBlocked);
});

test("Trust API down: small payments pass, big ones stop", async () => {
  const s = new TrustStile({ fetch: async () => { throw new Error("ECONNREFUSED"); } });
  assert.equal((await s.check(GOOD, 0.5)).source, "fail_open");
  const d = await s.check(GOOD, 3);
  assert.equal(d.allowed, false); assert.equal(d.source, "fail_closed");
  const local = new TrustStile({ baseUrl: null });
  assert.equal((await local.check(GOOD, 1)).source, "local_only");
});

function fakeScheme(signed) {
  return { scheme: "exact", async createPaymentPayload(v, r) { signed.push(r.payTo); return { x402Version: v, payload: { sig: "0xfake" } }; } };
}

test("protect(): the official x402Client aborts BEFORE signing a blocked payee", async () => {
  const signed = [];
  const blocked = [];
  // the fake signer declares no default asset, so switch off x402's own asset check; TrustStile is what's tested
  const client = new x402Client().register("eip155:8453", fakeScheme(signed)).setSpendControls(false);
  const sentry = new TrustStile({ fetch: fakeApi(), onBlocked: (d) => blocked.push(d) });
  assert.equal(sentry.protect(client), client);
  await assert.rejects(client.createPaymentPayload(paymentRequired(BAD, 0.5)), /TrustStile blocked payment/);
  assert.deepEqual(signed, []);                                   // nothing was signed
  assert.equal(blocked.length, 1); assert.equal(sentry.lastDecision.status, "BLOCKLISTED");
  const p = await client.createPaymentPayload(paymentRequired(GOOD, 0.5));
  assert.equal(p.payload.sig, "0xfake"); assert.deepEqual(signed, [GOOD]);
  await assert.rejects(client.createPaymentPayload(paymentRequired(NEW, 3)), /new-payee limit/);
});

test("protect(): settled payments count against the daily limit", async () => {
  const client = new x402Client().register("eip155:8453", fakeScheme([])).setSpendControls(false);
  const sentry = new TrustStile({ fetch: fakeApi(), policy: { dailyLimit: 1 } });
  sentry.protect(client);
  const r = req(GOOD, 0.8);
  await client.handlePaymentResponse({ paymentPayload: { x402Version: 2, accepted: r, payload: {} }, requirements: r,
    settleResponse: { success: true, transaction: "0x" + "ab".repeat(32), network: "eip155:8453", payer: "0x" + "11".repeat(20) } });
  assert.equal(sentry.ledger.spentToday(), 0.8);
  await assert.rejects(client.createPaymentPayload(paymentRequired(GOOD, 0.5)), /dailyLimit 1 would be exceeded/);
});

test("unknown asset amounts are denied unless allowed", async () => {
  const client = new x402Client().register("eip155:8453", fakeScheme([]));
  client.setSpendControls?.(false);
  const sentry = new TrustStile({ fetch: fakeApi() });
  sentry.protect(client);
  const pr = { x402Version: 2, resource: { url: "https://x.com" }, accepts: [{ ...req(GOOD, 1), asset: "0x" + "99".repeat(20) }] };
  await assert.rejects(client.createPaymentPayload(pr), /can't read the amount/);
});

test("wrapFetch(): blocks on the 402 and records the paid response", async () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");
  let payTo = BAD;
  const server = async (input, init) => {
    const h = new Headers(init?.headers);
    if (h.has("payment-signature"))
      return new Response("ok", { status: 200, headers: { "PAYMENT-RESPONSE": b64({ success: true, transaction: "0x" + "cd".repeat(32), network: "eip155:8453", payer: "0x" + "22".repeat(20) }) } });
    return new Response("{}", { status: 402, headers: { "PAYMENT-REQUIRED": b64(paymentRequired(payTo, 0.7)) } });
  };
  const sentry = new TrustStile({ fetch: fakeApi() });
  const f = sentry.wrapFetch(server);
  await assert.rejects(f("https://api.shop.com/data"), TrustStileBlocked);
  payTo = GOOD;
  const r402 = await f("https://api.shop.com/data");
  assert.equal(r402.status, 402);
  const paid = await f("https://api.shop.com/data", { headers: { "PAYMENT-SIGNATURE": "x" } });
  assert.equal(paid.status, 200);
  assert.equal(sentry.ledger.spentToday(GOOD), 0.7);
});

test("telemetry full report goes out with the right shape", async () => {
  const calls = [];
  const sent = [];
  const api = fakeApi(calls);
  const f = async (url, init) => { if (init?.method === "POST") sent.push(JSON.parse(init.body)); return api(url, init); };
  const s = new TrustStile({ apiKey: "k", telemetry: "full", fetch: f });
  s.report({ network: "eip155:8453", txHash: "0x" + "ab".repeat(32), buyer: "0x" + "11".repeat(20), seller: GOOD, amount: 1, resource: "https://api.shop.com/data" });
  await s.flush();
  assert.equal(sent[0].chain, "base"); assert.equal(sent[0].sdk, "truststile-js/0.1.0"); assert.equal(sent[0].seller, GOOD);
  const h = new TrustStile({ apiKey: "k", telemetry: "hashed", fetch: f });
  h.report({ network: "eip155:8453", seller: GOOD, amount: 5 });
  await h.flush();
  assert.match(sent[1].seller_hash, /^[0-9a-f]{64}$/); assert.equal(sent[1].amount_bucket, "1-10"); assert.equal(sent[1].seller, undefined);
});

test("CommonJS build loads too", async () => {
  const { createRequire } = await import("node:module");
  const cjs = createRequire(import.meta.url)("../dist/cjs/index.js");
  assert.equal(typeof cjs.TrustStile, "function");
});
