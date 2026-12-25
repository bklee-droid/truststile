# TrustStile Notes backlog

Rules: 1-minute reads (3-5 short paragraphs), plain English, facts re-checked with sources at writing time,
links to sources, honest about what TrustStile does and does not do. Not legal or financial advice.
Mark a topic [x] with the slug once its note is published.

## Published
- [x] fake-agent-skills-x402 (2026-12-23): skills.sh LeaderboardCoup fake skills
- [x] check-x402-payee (2026-12-23): four checks on the payTo wallet before signing

## Past incidents
- [ ] Address poisoning (lookalike addresses; e.g. the May 2024 ~$68M WBTC case) -> new-payee limits, payTo swap check
- [ ] Clipboard hijacker malware swapping copied addresses -> "is this the wallet this service normally uses?"
- [ ] Bybit hack (Feb 2025) and laundering paths -> 1-2 hop exposure
- [ ] Tornado Cash sanctions and delisting (Aug 2022 - Mar 2025) -> why mixer contact is still a signal
- [ ] Tornado "dusting" of public figures (2022) -> why received funds only caution, sent funds flag

## Evergreen
- [ ] Prompt injection that makes an agent pay -> limits belong in code, not in the prompt
- [ ] Why "new wallet" is not "bad wallet" -> small-payments policy
- [ ] Five rules for running an agent wallet
- [ ] The x402 payment flow in one picture: what each 402 field means
- [ ] Sanctions screening right before payment (general explainer, not legal advice)
- [ ] Agents should bring proof: signed check receipts (what a receipt shows, how to verify it, tamper-evident vs tamper-proof)
- [ ] After the payment: what an agent payment audit trail should record (request URL, check result, amount, payTo, tx hash) -> ProofLog plan
