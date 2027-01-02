// Thin Printify API client (https://api.printify.com/v1), modeled on
// stripeClient.ts: the token comes only from the environment
// (PRINTIFY_API_TOKEN, set in the Render dashboard — never committed), every
// call has a 15 s timeout (the EasyPost precedent in marketplaceShipping),
// and tests inject a fake client instead of this one.

export type PrintifyAddressTo = {
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  country: string;
  region: string;
  city: string;
  address1: string;
  address2?: string;
  zip: string;
};

export type PrintifyCreateOrderRequest = {
  external_id: string;
  label: string;
  line_items: { product_id: string; variant_id: number; quantity: number }[];
  shipping_method: number; // 1 = Standard
  send_shipping_notification: boolean;
  address_to: PrintifyAddressTo;
};

export type PrintifyShipment = {
  id?: string;
  carrier?: string;
  tracking_number?: string;
  delivered_at?: string | null;
};

export type PrintifyOrder = {
  id: string;
  external_id?: string | null;
  status: string;
  shipments?: PrintifyShipment[];
  [key: string]: unknown;
};

export type PrintifyProductVariant = {
  id: number;
  title: string;
  options?: Record<string, unknown>;
  is_enabled?: boolean;
};

export type PrintifyProduct = {
  id: string;
  title: string;
  variants: PrintifyProductVariant[];
  images: { src: string; variant_ids?: number[]; is_default?: boolean }[];
  [key: string]: unknown;
};

export type PrintifyShippingQuoteRequest = {
  line_items: { product_id: string; variant_id: number; quantity: number }[];
  shipping_method?: number;
  address_to: Partial<PrintifyAddressTo> & { country: string; zip: string };
};

export type PrintifyShippingMethodCost = {
  id: number; // 1 = Standard, 2 = Priority, 3 = Express
  total_shipping?: number; // cents
  [key: string]: unknown;
};

export interface PrintifyClient {
  listShops(): Promise<{ id: number; title: string }[]>;
  getProduct(shopId: string, productId: string): Promise<PrintifyProduct>;
  calculateShipping(shopId: string, request: PrintifyShippingQuoteRequest): Promise<PrintifyShippingMethodCost[]>;
  createOrder(shopId: string, request: PrintifyCreateOrderRequest): Promise<PrintifyOrder>;
  getOrder(shopId: string, orderId: string): Promise<PrintifyOrder>;
  findOrderByExternalId(shopId: string, externalId: string): Promise<PrintifyOrder | null>;
  sendToProduction(shopId: string, orderId: string): Promise<PrintifyOrder>;
  cancelOrder(shopId: string, orderId: string): Promise<PrintifyOrder>;
}

export class PrintifyApiError extends Error {
  readonly status: number;
  readonly body: string;
  constructor(status: number, body: string) {
    super(`Printify API request failed (HTTP ${status})${body ? `: ${body.slice(0, 300)}` : ""}`);
    this.name = "PrintifyApiError";
    this.status = status;
    this.body = body;
  }
}

const DEFAULT_BASE_URL = "https://api.printify.com/v1";

export function createPrintifyClient(options: {
  token: string;
  fetch?: typeof fetch;
  baseUrl?: string;
}): PrintifyClient {
  const doFetch = options.fetch ?? fetch;
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, "");
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${path}`, {
        method,
        signal: AbortSignal.timeout(15_000),
        headers: {
          Authorization: `Bearer ${options.token}`,
          "Content-Type": "application/json",
          "User-Agent": "ParkCollectorsApp/1.0 (Printify fulfillment)",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      // Network failures and timeouts are retryable by the caller; surface
      // them as status 0 so they are never mistaken for a Printify 4xx.
      throw new PrintifyApiError(0, error instanceof Error ? error.message : "network error");
    }
    const text = await response.text();
    if (!response.ok) throw new PrintifyApiError(response.status, text);
    return (text ? JSON.parse(text) : {}) as T;
  }
  return {
    listShops: () => request("GET", "/shops.json"),
    getProduct: (shopId, productId) =>
      request("GET", `/shops/${shopId}/products/${productId}.json`),
    calculateShipping: async (shopId, payload) => {
      const result = await request<{ standard?: PrintifyShippingMethodCost } & Record<string, PrintifyShippingMethodCost>>(
        "POST", `/shops/${shopId}/orders/shipping.json`, payload);
      // The shipping endpoint answers with one entry per delivery method,
      // keyed by method name; normalize to a list with the method id filled
      // in (1 = Standard per Printify's shipping_method numbering).
      const ids: Record<string, number> = { standard: 1, priority: 2, express: 3 };
      return Object.entries(result)
        .filter(([, value]) => value && typeof value === "object")
        .map(([key, value]) => ({ ...value, id: ids[key] ?? value.id ?? 0 }));
    },
    createOrder: (shopId, payload) => request("POST", `/shops/${shopId}/orders.json`, payload),
    getOrder: (shopId, orderId) => request("GET", `/shops/${shopId}/orders/${orderId}.json`),
    findOrderByExternalId: async (shopId, externalId) => {
      // Printify's order list has no external_id filter; page the most
      // recent orders and match client-side. Only used to adopt an order
      // after a duplicate-external_id 409, so recent orders are enough.
      const page = await request<{ data?: PrintifyOrder[] }>(
        "GET", `/shops/${shopId}/orders.json?limit=100&page=1`);
      return (page.data ?? []).find(order => order.external_id === externalId) ?? null;
    },
    sendToProduction: (shopId, orderId) =>
      request("POST", `/shops/${shopId}/orders/${orderId}/send_to_production.json`, {}),
    cancelOrder: (shopId, orderId) =>
      request("POST", `/shops/${shopId}/orders/${orderId}/cancel.json`, {}),
  };
}

let cached: PrintifyClient | null | undefined;

/** The production client, or null when the token/shop env is not set. The
 * token value is read here and nowhere else; it is never logged. */
export function getPrintifyClient(): PrintifyClient | null {
  if (cached !== undefined) return cached;
  const token = process.env.PRINTIFY_API_TOKEN?.trim();
  cached = token ? createPrintifyClient({ token }) : null;
  return cached;
}

/** Test hook: forget the cached client (env changes between tests). */
export function resetPrintifyClientCache() {
  cached = undefined;
}
