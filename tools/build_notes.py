"""Builds site/notes/*.html. Add a dict to NOTES, run `python tools/build_notes.py`, add the URL to site/sitemap.xml."""
import json, html, os, re
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "notes")
BASE = "https://masstask.com"

NOTES = [
 {
  "slug": "fake-agent-skills-x402",
  "date": "2026-12-23",
  "title": "4,980 fake agent skills: what it means for agents that can pay",
  "desc": "The LeaderboardCoup campaign flooded skills.sh with fake agent skills. Why install-time checks are only half the defense once your agent holds a wallet.",
  "body": """
<p>On December 21, JFrog reported a campaign it calls LeaderboardCoup: at least 4,980 fake skills for AI coding agents on skills.sh, built to plant an information stealer on Windows. About 3,778 sat on 33 free sites on surge.sh and about 1,200 more in roughly 100 new GitHub repositories with names ending in "-kit". Each skill tells the coding agent to run a script without asking the user, and the skills climbed the rankings on install counts the researchers believe were faked.</p>
<p>Vercel has since pulled the surge.sh sources from the skills.sh leaderboards and search. Its bulletin makes a point worth repeating: removing a listing does not remove a skill you already installed. If you installed skills from there, check the source URL in your install command or shell history. And treat rank and install counts as marketing, not as a safety signal.</p>
<p>The payment angle is the part people skip. A skill is a set of instructions your agent follows. This campaign used that to run an infostealer, but the same trick works on an agent that holds a wallet: "pay this x402 endpoint", or "use this wallet for that service instead". Install-time review is one half of the defense. The other half is a check at the moment money moves, and that check should not care how the instruction got into the agent.</p>
<p>What we would do today:</p>
<ul>
<li>Keep agent wallets small, and refill them instead of funding them up front.</li>
<li>Set per-payment and daily limits in code, outside the prompt, where an injected instruction can't rewrite them.</li>
<li>Check the payee after the 402 arrives and before the agent signs.</li>
<li>Log every payment with the URL that asked for it.</li>
</ul>
<p>TrustStile covers the last three. It does not scan skills; use the auditing tools and source checks for that.</p>
""",
  "sources": [
   ("The Next Web: JFrog finds 4,980 fake AI agent skills pushing an infostealer on skills.sh", "https://thenextweb.com/news/fake-ai-agent-skills-skills-sh-jfrog-windows-infostealer"),
   ("The Hacker News: Nearly 5,000 fake AI agent skills flood skills.sh", "https://thehackernews.com/2026/12/nearly-5000-fake-ai-agent-skills-flood.html"),
   ("Vercel security bulletin: Malicious agent skills listed on skills.sh", "https://vercel.com/kb/bulletin/security-bulletin-malicious-agent-skills-listed-on-skills-sh"),
  ],
 },
 {
  "slug": "check-x402-payee",
  "date": "2026-12-23",
  "title": "Check the payee after the 402 arrives, before your agent signs",
  "desc": "An x402 response tells your agent whom to pay. Four checks to run on the payTo wallet before signing, in the order that catches the most.",
  "body": """
<p>In x402, a paid API answers the first request with HTTP 402 and a list of payment requirements: the network, the asset, the amount and <code>payTo</code>, the wallet to pay. Most clients pick a requirement and sign it. Nothing in that step asks whether this wallet should be getting your money.</p>
<p>That gap matters because the 402 comes from whatever answered the request. A compromised server, a lookalike domain or an injected instruction can all hand your agent a different wallet, and the signature looks exactly like a normal one.</p>
<p>Four checks, in the order that catches the most for the least work:</p>
<ul>
<li><strong>Your own limits.</strong> Per payment, per day, per payee. Local, instant, and they hold even when every other check is fooled.</li>
<li><strong>Is this the wallet this service normally uses?</strong> A familiar URL asking you to pay an unfamiliar wallet is the clearest sign of a swap.</li>
<li><strong>Sanctions and exposure.</strong> Is the wallet on the OFAC or UK lists, or one or two hops from one? Did it just send funds into a mixer?</li>
<li><strong>New payees get small amounts.</strong> Every honest seller starts with a new wallet, so don't block them; cap them until they have history.</li>
</ul>
<p>With the TrustStile SDK this runs inside the x402 client hook, before the signature, in one line: <code>sentry.protect(client)</code> in TypeScript or the <code>TrustStileTransport</code> in Python. From Claude or any MCP client, call <code>check_payee</code> with the wallet and the URL.</p>
""",
  "sources": [
   ("x402 on GitHub (Coinbase)", "https://github.com/coinbase/x402"),
   ("TrustStile README: integration and policy options", "https://github.com/bklee-droid/truststile"),
  ],
 },
]

CTA = """<div class="cta"><h2>TrustStile</h2>
<p>Free pre-payment risk checks and spending limits for AI agents that pay with x402.</p>
<p><code>pip install truststile</code> · <code>npm install truststile</code> · MCP: <code>io.github.bklee-droid/truststile</code></p>
<p><a href="/check">Check a wallet for free</a> · <a href="/">Overview</a> · <a href="https://github.com/bklee-droid/truststile">GitHub</a></p></div>"""

def page(title, desc, url, body, ld, og_type="article"):
    t = html.escape(title); d = html.escape(desc)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t} · TrustStile Notes</title>
<meta name="description" content="{d}">
<link rel="canonical" href="{url}">
<meta name="theme-color" content="#f3f1ea">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;700;800&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
<link rel="stylesheet" href="/notes/notes.css">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="TrustStile by MassTask">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{BASE}/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@truststile">
<meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{d}">
<meta name="twitter:image" content="{BASE}/og.png">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
</head>
<body>
<header><div class="wrap"><a class="brand" href="/"><img src="/favicon.svg" alt="">TrustStile</a>
<nav><a href="/check">Check a wallet</a><a href="/notes">Notes</a><a href="https://github.com/bklee-droid/truststile">GitHub</a></nav></div></header>
<main><div class="wrap">
{body}
</div></main>
<footer><div class="wrap">© 2026 MassTask. TrustStile is built by MassTask. Notes are short and dated; check the linked sources for updates.</div></footer>
</body>
</html>
"""

pub = {"@type": "Organization", "name": "MassTask", "url": BASE + "/"}
for n in NOTES:
    url = f"{BASE}/notes/{n['slug']}"
    src = "".join(f'<li><a href="{u}">{html.escape(t)}</a></li>' for t, u in n["sources"])
    body = (f'<div class="kicker">Note</div><h1>{html.escape(n["title"])}</h1>'
            f'<div class="meta"><time datetime="{n["date"]}">{n["date"]}</time> · {max(1, round(len(re.sub("<[^>]+>", " ", n["body"]).split()) / 220))} min read</div>'
            f'{n["body"]}<div class="sources"><h2>Sources</h2><ul>{src}</ul></div>{CTA}')
    ld = {"@context": "https://schema.org", "@type": "Article", "headline": n["title"], "description": n["desc"],
          "datePublished": n["date"], "dateModified": n["date"], "url": url, "image": BASE + "/og.png",
          "author": pub, "publisher": pub, "mainEntityOfPage": url}
    open(f"{OUT}/{n['slug']}.html", "w", encoding="utf-8").write(page(n["title"], n["desc"], url, body, ld))

items = "".join(f'<li><a href="/notes/{n["slug"]}">{html.escape(n["title"])}</a><div class="d">{n["date"]}</div><p>{html.escape(n["desc"])}</p></li>' for n in NOTES)
idx_body = ('<div class="kicker">TrustStile Notes</div><h1>Short notes on AI agent payment security</h1>'
            '<div class="meta">One-minute reads on x402, agent wallets and what to check before an agent pays.</div>'
            f'<ul class="list">{items}</ul>{CTA}')
ld = {"@context": "https://schema.org", "@type": "Blog", "name": "TrustStile Notes", "url": BASE + "/notes", "publisher": pub,
      "blogPost": [{"@type": "BlogPosting", "headline": n["title"], "datePublished": n["date"], "url": f"{BASE}/notes/{n['slug']}"} for n in NOTES]}
open(f"{OUT}/index.html", "w", encoding="utf-8").write(page("Short notes on AI agent payment security",
     "One-minute notes from TrustStile on x402 payments, agent wallets and what to check before an AI agent pays.", BASE + "/notes", idx_body, ld, "website"))
print("written", [n["slug"] for n in NOTES])
