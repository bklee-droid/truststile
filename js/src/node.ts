/** Node.js helpers: `import { fileLedger } from "truststile/node"`. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { LedgerEntry, LedgerStore } from "./ledger.js";

/** Keep the spend ledger in a JSON file, so daily limits survive restarts. */
export function fileLedger(path: string): LedgerStore {
  return {
    load: () => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as LedgerEntry[]) : []),
    save: (entries) => writeFileSync(path, JSON.stringify(entries)),
  };
}
