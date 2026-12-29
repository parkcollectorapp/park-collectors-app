import { MarketplaceError } from "./marketplacePolicy";
import { logger } from "./logger";

export type LabelParcel = { weightOz: number; length: number; width: number; height: number };
export type LabelAddress = { name: string; line1: string; line2?: string; city: string; state: string; postalCode: string; country: string };
export type LabelRate = { id: string; carrier: string; service: string; cents: number; deliveryDays: number | null };
export interface EasyPostShipment {
  id: string;
  reference: string;
  mode: string;
  rates?: { id: string; carrier: string; service: string; rate: string; currency: string; delivery_days?: number | null }[];
  selected_rate?: NonNullable<EasyPostShipment["rates"]>[number] | null;
  tracking_code?: string | null;
  postage_label?: { label_url?: string | null; label_pdf_url?: string | null } | null;
  refund_status?: string | null;
}
/** Customs declaration data for international shipments, supplied by the caller from the paid order. */
export type LabelCustoms = { description: string; valueCents: number; signer: string };
export interface LabelProvider {
  create(orderId: string, from: LabelAddress, to: LabelAddress, parcel: LabelParcel, customs?: LabelCustoms): Promise<EasyPostShipment>;
  retrieve(id: string): Promise<EasyPostShipment>;
  buy(id: string, rateId: string): Promise<EasyPostShipment>;
}

export class EasyPostLabelError extends MarketplaceError {
  constructor(message: string, public readonly rejectedBeforePurchase = false) { super(message, 503); }
}

// Provider messages go only to the authorized seller/owner, never to logs.
// Do not expose raw response bodies, request headers, or credentials.
export function labelFailureDetails(payload: unknown, secret = ""): { code: string | null; detail: string } {
  const clean = (value: unknown) => {
    if (typeof value !== "string") return "";
    return (secret ? value.split(secret).join("[redacted]") : value)
      .replace(/\b(?:EZAK|EZTK|sk_live_|sk_test_)[a-zA-Z0-9_-]+/g, "[redacted]")
      .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  };
  if (!payload || typeof payload !== "object" || !("error" in payload)) return { code: null, detail: "" };
  const error = payload.error;
  if (!error || typeof error !== "object") return { code: null, detail: "" };
  const code = "code" in error && typeof error.code === "string" && /^[A-Z][A-Z0-9_.]{0,79}$/.test(error.code)
    ? error.code : null;
  const messages = ["message" in error ? clean(error.message) : ""];
  if ("errors" in error && Array.isArray(error.errors)) {
    for (const entry of error.errors.slice(0, 5)) {
      if (typeof entry === "string") messages.push(clean(entry));
      else if (entry && typeof entry === "object") {
        const message = clean(entry.message);
        // A field label helps locate invalid inputs without exposing suggestions
        // or other provider metadata that may contain address/account data.
        const field = typeof entry.field === "string" && /^[a-z_][a-z0-9_.]{0,59}$/.test(entry.field) ? entry.field : "";
        if (message) messages.push(field ? `${field}: ${message}` : message);
      }
    }
  }
  return { code, detail: [...new Set(messages.filter(Boolean))].join(" · ").slice(0, 900) };
}

export class EasyPostLabels implements LabelProvider {
  private async request(path: string, body?: unknown): Promise<EasyPostShipment> {
    const key = process.env.EASYPOST_API_KEY?.trim();
    if (!key) throw new EasyPostLabelError("Shipping labels need the owner's EasyPost API key. You can still arrange postage separately.", true);
    let response: Response;
    try {
      response = await fetch(`https://api.easypost.com/v2${path}`, {
        method: body ? "POST" : "GET", signal: AbortSignal.timeout(25_000),
        headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`, "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch { throw new EasyPostLabelError("EasyPost did not confirm the request. Check label status before trying anything else."); }
    if (!response.ok) {
      let payload: unknown;
      try { payload = await response.json(); } catch { /* An HTML/empty error still uses the safe fallback. */ }
      const failure = labelFailureDetails(payload, key);
      const operation = path.endsWith("/buy") ? "buy" : body ? "create" : "retrieve";
      logger.warn({ provider: "easypost", operation, upstreamStatus: response.status, providerCode: failure.code },
        "EasyPost label request rejected");
      const fallback = response.status === 402 ? "Check your EasyPost billing balance."
        : response.status === 401 || response.status === 403 ? "The owner needs to check EasyPost authorization."
          : "Check the addresses, package, and EasyPost account.";
      const detail = failure.detail || fallback;
      throw new EasyPostLabelError(`EasyPost rejected the label request (HTTP ${response.status}${failure.code ? `; ${failure.code}` : ""}). ${detail}`,
        [400, 401, 402, 403, 404, 422].includes(response.status));
    }
    try { return await response.json() as EasyPostShipment; }
    catch { throw new EasyPostLabelError("EasyPost returned an unreadable response. Check label status before trying anything else."); }
  }
  create(orderId: string, from: LabelAddress, to: LabelAddress, parcel: LabelParcel, customs?: LabelCustoms) {
    const address = (value: LabelAddress) => ({
      name: value.name, street1: value.line1, street2: value.line2 || undefined,
      city: value.city, state: value.state, zip: value.postalCode, country: value.country,
    });
    // Carriers require a customs declaration whenever the destination country
    // differs from the origin; without one EasyPost rejects international
    // label purchases. Values come from the paid order (item price + seller
    // name as signer), never from buyer input at label time.
    const international = to.country.toUpperCase() !== from.country.toUpperCase();
    const customsInfo = international && customs ? {
      eel_pfc: "NOEEI 30.37(a)",
      contents_type: "merchandise",
      customs_certify: true,
      customs_signer: customs.signer,
      non_delivery_option: "return",
      restriction_type: "none",
      customs_items: [{
        description: customs.description.slice(0, 50),
        quantity: 1,
        value: (customs.valueCents / 100).toFixed(2),
        weight: parcel.weightOz,
        origin_country: from.country.toUpperCase(),
      }],
    } : undefined;
    return this.request("/shipments", { shipment: {
      reference: orderId, from_address: address(from), to_address: address(to),
      parcel: { weight: parcel.weightOz, length: parcel.length, width: parcel.width, height: parcel.height },
      ...(customsInfo ? { customs_info: customsInfo } : {}),
      options: { label_format: "PDF" },
    } });
  }
  retrieve(id: string) { return this.request(`/shipments/${encodeURIComponent(id)}`); }
  buy(id: string, rateId: string) { return this.request(`/shipments/${encodeURIComponent(id)}/buy`, { rate: { id: rateId } }); }
}
