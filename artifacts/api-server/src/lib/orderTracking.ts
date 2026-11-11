import { GetOrderTrackingResponse } from "@workspace/api-zod";
import { MarketplaceError } from "./marketplacePolicy";
import type { PoolClient } from "@workspace/db";

type Sql = Pick<PoolClient, "query">;

/** No tracking aggregator is authorized. Until a direct carrier connection is
 * configured, return an explicit unavailable state without making any external
 * request, registering a paid tracker, or changing financial/order state.
 * EasyPost shipping labels remain a separate, explicitly confirmed purchase. */
export class OrderTrackingService {
  async forViewer(sql: Sql, id: string, viewer: { id: string; admin: boolean }) {
    const { rows: [order] } = await sql.query<{ tracking_number: string | null }>(
      `SELECT id,carrier,tracking_number,label_shipment_id,created_at
       FROM marketplace_orders WHERE id=$1 AND ($3::boolean OR buyer_id=$2 OR seller_id=$2)`,
      [id, viewer.id, viewer.admin],
    );
    if (!order) throw new MarketplaceError("Order not found.", 404);
    const hasTracking = Boolean(order.tracking_number?.trim());
    return GetOrderTrackingResponse.parse({
      status: hasTracking ? "not_connected" : "unknown",
      estimatedDelivery: null, updatedAt: null, checkedAt: new Date().toISOString(),
      testMode: false, events: [],
      message: hasTracking
        ? "Your tracking number is saved. Automatic updates require a direct carrier connection, which is not connected yet. No paid tracking lookup was made."
        : "Tracking hasn’t been added yet.",
    });
  }
}

export const orderTracking = new OrderTrackingService();
