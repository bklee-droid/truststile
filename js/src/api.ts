/** Thin client for the hosted Trust API (uses the global fetch). */
export const DEFAULT_URL = "https://trust-api-production-e5d50853.up.railway.app";

export class TrustApiError extends Error {
  constructor(public status: number, public body: string) {
    super(`Trust API HTTP ${status}: ${body.slice(0, 200)}`);
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class TrustApi {
  readonly base: string;
  private headers: Record<string, string>;
  constructor(apiKey: string | undefined, baseUrl: string = DEFAULT_URL, private fetchFn: FetchLike = (i, n) => fetch(i, n), private timeoutMs = 4000) {
    this.base = baseUrl.replace(/\/+$/, "");
    this.headers = apiKey ? { "X-API-Key": apiKey } : {};
  }

  private async req(path: string, init: RequestInit = {}, timeoutMs = this.timeoutMs): Promise<any> {
    const signal = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(timeoutMs) : undefined;
    const r = await this.fetchFn(`${this.base}${path}`, {
      ...init,
      headers: { ...this.headers, ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers as Record<string, string> | undefined) },
      signal,
    });
    if (!r.ok) throw new TrustApiError(r.status, await r.text().catch(() => ""));
    return r.json();
  }

  score(target: string, resource?: string): Promise<any> {
    const q = new URLSearchParams({ target, ...(resource ? { resource } : {}) });
    return this.req(`/v1/score?${q}`);
  }
  report(log: Record<string, unknown>): Promise<any> {
    return this.req("/v1/telemetry/deal-log", { method: "POST", body: JSON.stringify(log) }, 10000);
  }
  blockSignal(target: string, action: "add" | "remove", reason?: string | null, related: string[] = []): Promise<any> {
    return this.req("/v1/signals/blocklist", { method: "POST", body: JSON.stringify({ target, action, reason: reason ?? null, related }) }, 10000);
  }
  me(): Promise<any> {
    return this.req("/v1/me");
  }
  createKey(name?: string): Promise<any> {
    return this.req("/v1/keys", { method: "POST", body: JSON.stringify(name ? { name } : {}) }, 15000);
  }
}
