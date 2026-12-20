/** Remembers what this agent already spent, so daily limits hold across calls. */
export interface LedgerEntry {
  ts: number; // ms since epoch
  to: string;
  amount: number;
  tx?: string | null;
  resource?: string | null;
}

/** Plug in persistence (file, KV, database). In memory if omitted. See `truststile/node` for a file store. */
export interface LedgerStore {
  load(): LedgerEntry[];
  save(entries: LedgerEntry[]): void;
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const WEEK = 7 * 86400_000;

export class Ledger {
  private entries: LedgerEntry[];
  constructor(private store?: LedgerStore) {
    try {
      this.entries = store ? store.load() : [];
    } catch {
      this.entries = [];
    }
  }

  add(counterparty: string, amount: number, tx?: string | null, resource?: string | null): void {
    const now = Date.now();
    this.entries.push({ ts: now, to: counterparty.toLowerCase(), amount: Number(amount), tx: tx ?? null, resource: resource ?? null });
    this.entries = this.entries.filter((e) => now - e.ts < WEEK);
    this.store?.save(this.entries);
  }

  spentToday(counterparty?: string): number {
    const today = day(Date.now());
    const cp = counterparty?.toLowerCase();
    return this.entries
      .filter((e) => day(e.ts) === today && (cp === undefined || e.to === cp))
      .reduce((s, e) => s + e.amount, 0);
  }

  history(): LedgerEntry[] {
    return [...this.entries];
  }
}
