#!/usr/bin/env node
/** npx truststile signup | status */
import { TrustApi, DEFAULT_URL } from "./api.js";

const [cmd, name] = process.argv.slice(2);
const base = process.env.TRUSTSTILE_API_URL || DEFAULT_URL;

async function main() {
  if (cmd === "signup") {
    const r = await new TrustApi(undefined, base).createKey(name);
    console.log(`Your free TrustStile API key (shown once, store it now):\n\n  ${r.api_key}\n`);
    console.log(`Tier: ${r.tier}, ${r.monthly_quota} calls/month. Set it as TRUSTSTILE_API_KEY.`);
  } else if (cmd === "status") {
    const key = process.env.TRUSTSTILE_API_KEY;
    if (!key) throw new Error("set TRUSTSTILE_API_KEY first (npx truststile signup)");
    console.log(JSON.stringify(await new TrustApi(key, base).me(), null, 2));
  } else {
    console.log("usage: npx truststile signup [project-name] | npx truststile status");
  }
}
main().catch((e) => {
  console.error(e?.message ?? e);
  process.exit(1);
});
