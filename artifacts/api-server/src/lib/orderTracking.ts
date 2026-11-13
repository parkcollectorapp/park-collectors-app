import { GetOrderTrackingResponse } from "@workspace/api-zod";
import { MarketplaceError } from "./marketplacePolicy";
import type { PoolClient } from "@workspace/db";
import { EasyPostTracking, type EasyPostTracker } from "./easyPostTracking";

type Sql = Pick<PoolClient, "query">;
type Progress = ReturnType<typeof GetOrderTrackingResponse.parse>;
type Order = { carrier: string | null; tracking_number: string | null; label_shipment_id: string | null; created_at: Date | string; state: string };
const DAY = 86_400_000;
const carrierNames: Record<string, string> = { usps: "USPS", "unitedstatespostalservice": "USPS", ups: "UPS", upsdap: "UPS", fedex: "FedEx" };
const date = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;

/** Read-only with respect to orders and money. Provider tracker registration
 * is owner-authorized; existing purchased-label trackers are always reused. */
export class OrderTrackingService {
  private readonly pending = new Map<string, Promise<Progress>>();
  private readonly cache = new Map<string, { expires: number; value: Progress }>();
  constructor(private readonly provider = new EasyPostTracking(), private readonly now = () => Date.now()) {}

  async forViewer(sql: Sql, id: string, viewer: { id: string; admin: boolean; guestOrder?: boolean }) {
    const { rows: [order] } = await sql.query<Order>(
      `SELECT id,carrier,tracking_number,label_shipment_id,created_at,state
       FROM marketplace_orders WHERE id=$1 AND ($3::boolean OR ($4::boolean AND buyer_id IS NULL) OR buyer_id=$2 OR seller_id=$2)`,
      [id, viewer.id, viewer.admin, viewer.guestOrder ?? false],
    );
    if (!order) throw new MarketplaceError("Order not found.", 404);
    const code = order.tracking_number?.replace(/\s/g, "");
    const empty = (message: string) => GetOrderTrackingResponse.parse({
      status: "unknown",
      estimatedDelivery: null, updatedAt: null, checkedAt: new Date().toISOString(),
      testMode: false, events: [], message,
    });
    if (!code) return empty("Tracking hasn’t been added yet.");
    const carrier = carrierNames[(order.carrier ?? "").toLowerCase().replace(/[^a-z]/g, "")];
    if (!carrier) throw new MarketplaceError("Live tracking supports USPS, UPS and FedEx. Ask the seller to check the carrier.", 400);
    // Authorization is checked before consulting any cached private shipment data.
    const key = JSON.stringify([id, carrier, code, order.label_shipment_id, order.state]);
    const cached = this.cache.get(key);
    if (cached && cached.expires > this.now()) return cached.value;
    const pending = this.pending.get(key);
    if (pending) return pending;
    const load = (async () => {
      let tracker = order.label_shipment_id ? await this.provider.forShipment(order.label_shipment_id) : null;
      if (tracker && tracker.tracking_code !== code) tracker = null;
      if (!tracker) {
        const created = new Date(order.created_at).getTime();
        if (!Number.isFinite(created)) throw new MarketplaceError("The order date needs owner review before tracking can be registered.", 409);
        // Search the provider's durable records after app restarts, rather than
        // POSTing a fresh tracker on every refresh. A failed lookup never creates.
        tracker = await this.provider.find(code, carrier, new Date(created - 7 * DAY).toISOString());
        if (!tracker) {
          // Never bill for re-registering old/completed/cancelled shipments once
          // the provider's three-month deduplication window may have elapsed.
          if (this.now() - created > 80 * DAY || !["paid", "shipped"].includes(order.state))
            return empty("No existing carrier tracker was found for this older or completed order. No new tracking charge was created.");
          tracker = await this.provider.create(code, carrier);
        }
      }
      return this.progress(tracker, code);
    })();
    this.pending.set(key, load);
    try {
      const value = await load;
      if (this.cache.size >= 500) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, { value, expires: this.now() + 60_000 });
      return value;
    } finally { this.pending.delete(key); }
  }

  private progress(tracker: EasyPostTracker, code: string): Progress {
    if (!tracker?.id?.startsWith("trk_") || tracker.tracking_code !== code || !["test", "production"].includes(tracker.mode))
      throw new MarketplaceError("EasyPost returned tracking that does not match this shipment.", 503);
    const events = (tracker.tracking_details ?? []).map(event => ({
      status: event.status ?? "unknown", message: event.message || "Carrier update",
      occurredAt: date(event.datetime),
      location: event.tracking_location
        ? [event.tracking_location.city, event.tracking_location.state, event.tracking_location.zip, event.tracking_location.country].filter(Boolean).join(", ") || null
        : null,
    })).sort((a, b) => Date.parse(b.occurredAt ?? "") - Date.parse(a.occurredAt ?? ""));
    return GetOrderTrackingResponse.parse({
      status: tracker.status || "unknown", estimatedDelivery: date(tracker.est_delivery_date),
      updatedAt: date(tracker.updated_at), checkedAt: new Date(this.now()).toISOString(),
      testMode: tracker.mode === "test", events,
      message: events.length ? null : "The carrier has not provided any tracking scans yet.",
    });
  }
}

export const orderTracking = new OrderTrackingService();
