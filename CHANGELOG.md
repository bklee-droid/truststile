# Changelog

## 0.2.1
- Project info only: new description and keywords, website https://masstask.com. No SDK code changes.
- Server side (already live, no upgrade needed): rules-0.3 adds 1-2 hop exposure, mixer and gas-funder
  checks, payTo-swap detection on every tier, and blocks payments to a known mixer or scam address itself.
- Also available: remote MCP server (`/mcp`, in the official MCP Registry) and a TypeScript SDK (`npm install truststile`).

## 0.2.0
- **Renamed from `paysentry` to `truststile`** (package, import, CLI, env vars `TRUSTSTILE_API_KEY` / `TRUSTSTILE_API_URL`; the old `PAYSENTRY_*` env vars still work).
- New payees are no longer hard-blocked: with no red flags they get small payments only
  (`Policy.new_payee_max_amount=2`, `new_payee_daily=10`). Replaces `unknown_max_amount`.
- Decisions and `TrustStileBlocked` carry an `appeal_url`. Appeals process: APPEALS.md.

## 0.1.1
- Project links (source, issues, demo) on PyPI. No code changes.

## 0.1.0
- First release: local limits and lists, Trust API risk check, x402 transport, opt-in telemetry,
  shared blocklist with vote protection, `truststile signup` / `truststile status`, demo agent.
