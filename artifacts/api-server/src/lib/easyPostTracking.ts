import { MarketplaceError } from "./marketplacePolicy";

export type EasyPostTracker = {
  id: string; tracking_code: string; carrier: string; mode: string; status: string;
  created_at?: string; updated_at?: string; est_delivery_date?: string | null;
  tracking_details?: Array<{
    status?: string; message?: string; datetime?: string;
    tracking_location?: { city?: string | null; state?: string | null; country?: string | null; zip?: string | null };
  }>;
};

export class EasyPostTracking {
  constructor(
    private readonly network: typeof fetch = fetch,
    private readonly getKey = () => process.env.EASYPOST_API_KEY?.trim(),
  ) {}

  private async request(path: string, body?: unknown): Promise<unknown> {
    const key = this.getKey();
    if (!key) throw new MarketplaceError("Live tracking needs the owner's EasyPost connection.", 503);
    let response: Response;
    try {
      response = await this.network(`https://api.easypost.com/v2${path}`, {
        method: body ? "POST" : "GET", signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`, "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new MarketplaceError("EasyPost tracking is temporarily unavailable. Please try again shortly.", 503);
    }
    if (!response.ok) {
      // Never expose provider response bodies, credentials, or recipient details.
      throw new MarketplaceError(
        response.status === 402 ? "EasyPost tracking needs the owner's billing attention."
          : response.status === 401 || response.status === 403 ? "The owner needs to check the EasyPost tracking connection."
            : "EasyPost could not load tracking for this shipment. Please check the carrier and tracking number.",
        503,
      );
    }
    try { return await response.json(); }
    catch { throw new MarketplaceError("EasyPost returned an unreadable tracking response.", 503); }
  }

  async forShipment(id: string): Promise<EasyPostTracker | null> {
    const shipment = await this.request(`/shipments/${encodeURIComponent(id)}`) as { tracker?: EasyPostTracker | null };
    return shipment.tracker ?? null;
  }

  async find(code: string, carrier: string, since: string): Promise<EasyPostTracker | null> {
    const params = new URLSearchParams({ "tracking_codes[]": code, carrier, start_datetime: since, page_size: "100" });
    const result = await this.request(`/trackers?${params}`) as { trackers?: EasyPostTracker[] };
    if (!Array.isArray(result.trackers)) throw new MarketplaceError("EasyPost returned an unreadable tracking list.", 503);
    return result.trackers
      .filter(tracker => tracker.tracking_code === code && tracker.carrier.toLowerCase() === carrier.toLowerCase())
      .sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? ""))[0] ?? null;
  }

  async create(code: string, carrier: string): Promise<EasyPostTracker> {
    // EasyPost also deduplicates same-account/code/carrier trackers for three
    // months, covering simultaneous requests across processes and uncertain POSTs.
    return await this.request("/trackers", { tracker: { tracking_code: code, carrier } }) as EasyPostTracker;
  }
}
