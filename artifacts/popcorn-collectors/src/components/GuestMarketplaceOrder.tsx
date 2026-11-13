import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import type { MarketplaceOrder } from "@workspace/api-client-react";
import { centsLabel } from "@/lib/marketplaceMoney";
import "./guest-marketplace.css";

type GuestOrder = MarketplaceOrder & {
  deliveryIssue?: { category: string; details: string; reportedAt: string; resolvedAt: string | null; resolution: string | null } | null;
};
type Tracking = { status: string; estimatedDelivery: string | null; events: { status: string; message: string; occurredAt: string | null; location: string | null }[]; message: string | null };
const categories = [
  ["description", "Item differs from description"],
  ["packaging", "Packaging problem"],
  ["damage", "Item arrived damaged"],
  ["missing", "Something is missing"],
  ["other", "Other problem"],
] as const;

async function responseData<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "This request could not be completed.");
  return data as T;
}

export function GuestMarketplaceOrderPage() {
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [satisfied, setSatisfied] = useState(false);
  const [understandsPayout, setUnderstandsPayout] = useState(false);
  const [issueCategory, setIssueCategory] = useState("description");
  const [issueDetails, setIssueDetails] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [trackingBusy, setTrackingBusy] = useState(false);

  const loadOrder = async () => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    const orderId = params.get("order");
    const response = token && orderId
      ? await fetch("/api/marketplace/guest-access", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, token }),
      })
      : await fetch("/api/marketplace/guest-order", { credentials: "include" });
    const data = await responseData<GuestOrder>(response);
    if (token) {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.search = "";
      window.history.replaceState(window.history.state, "", cleanUrl.pathname);
    }
    return data;
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    void loadOrder().then(data => { if (active) setOrder(data); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : "The order could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const refreshTracking = async () => {
    if (!order) return;
    setTrackingBusy(true); setError("");
    try {
      const response = await fetch(`/api/marketplace/guest-order/${encodeURIComponent(order.id)}/tracking`, { credentials: "include" });
      setTracking(await responseData<Tracking>(response));
    } catch (err) { setError(err instanceof Error ? err.message : "Tracking could not be loaded."); }
    finally { setTrackingBusy(false); }
  };
  useEffect(() => {
    if (order?.trackingNumber) void refreshTracking();
  }, [order?.id, order?.trackingNumber]);

  const runAction = async (action: "receive" | "report_issue", extra?: Record<string, string>) => {
    if (!order) return;
    setActionBusy(true); setError("");
    try {
      const response = await fetch(`/api/marketplace/guest-order/${encodeURIComponent(order.id)}/action`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      setOrder(await responseData<GuestOrder>(response));
      setSatisfied(false); setUnderstandsPayout(false); setIssueDetails("");
    } catch (err) { setError(err instanceof Error ? err.message : "The order could not be updated."); }
    finally { setActionBusy(false); }
  };

  const reportIssue = (event: FormEvent) => {
    event.preventDefault();
    if (!issueDetails.trim()) { setError("Describe the issue before sending it."); return; }
    void runAction("report_issue", { issueCategory, issueDetails: issueDetails.trim() });
  };

  if (loading) return <div className="loading-grid" role="status">Loading your secure order…</div>;
  if (!order) return <section className="signed-out-panel surface">
    <h1 className="story">{new URLSearchParams(window.location.search).get("checkout") === "success" ? "Thank you for your purchase" : "Secure order link"}</h1>
    <p>{new URLSearchParams(window.location.search).get("checkout") === "success"
      ? "Your payment is being verified. We’ll email a private link to manage the order at the address entered during checkout."
      : error || "Open the latest secure order link from your email to view tracking and manage delivery."}</p>
    {new URLSearchParams(window.location.search).get("checkout") === "success" &&
      <div className="collection-header-actions"><Link href="/sign-up" className="button-gold">Create an app account</Link><p>Use the same verified email you entered at checkout to attach this order.</p></div>}
    <Link href="/listings" className="button-gold">Browse marketplace</Link>
  </section>;

  const activeOrder = ["paid", "shipped", "delivered"].includes(order.state) && Boolean(order.paidAt);
  const issueOpen = Boolean(order.deliveryIssue && !order.deliveryIssue.resolvedAt);
  const address = order.shippingDetails as { name?: string; address?: Record<string, string | null> } | null;
  const addr = address?.address ?? {};
  return <section className="order-card surface guest-order-card" data-testid="guest-order">
    <div className="eyebrow">PRIVATE GUEST ORDER</div>
    <h1 className="story">{order.bucketName}</h1>
    <p className="order-meta">Order {order.id} · {order.state}</p>
    <div className="money-grid">
      <span>Items</span><span>{centsLabel(order.itemCents)}</span>
      <span>Shipping</span><span>{centsLabel(order.shippingCents)}</span>
      <strong>Total paid</strong><strong>{centsLabel(order.grossCents)}</strong>
    </div>
    <p className="order-meta">Seller: {order.sellerName}</p>
    <p className="order-meta">Ship to: {[address?.name, addr.line1, addr.line2, [addr.city, addr.state, addr.postal_code].filter(Boolean).join(" "), addr.country].filter(Boolean).join(", ") || "Address not available yet"}</p>
    <p className="order-meta">Purchase, shipping and delivery updates are sent to the checkout email. Do not share this private order link.</p>

    {order.trackingNumber && <section className="guest-tracking">
      <h2 className="story">Tracking</h2>
      {tracking ? <>
        <p><strong>{tracking.status}</strong>{tracking.estimatedDelivery ? ` · estimated ${new Date(tracking.estimatedDelivery).toLocaleDateString()}` : ""}</p>
        {tracking.message && <p className="order-meta">{tracking.message}</p>}
        {!!tracking.events.length && <ol className="tracking-events">{tracking.events.map((event, index) =>
          <li key={`${event.occurredAt}-${index}`}><strong>{event.status}</strong> · {event.message}
            {event.location && ` · ${event.location}`}{event.occurredAt && ` · ${new Date(event.occurredAt).toLocaleString()}`}</li>)}</ol>}
      </> : <p className="order-meta">Carrier updates do not confirm receipt or release seller funds.</p>}
      <button type="button" className="button-quiet" onClick={() => void refreshTracking()} disabled={trackingBusy}>{trackingBusy ? "Checking…" : "Refresh tracking"}</button>
    </section>}

    {order.deliveryIssue && <div className={issueOpen ? "market-warning" : "community-note"}>
      {issueOpen ? "A delivery issue is under review. Seller funds remain on hold." : `Issue resolution: ${order.deliveryIssue.resolution ?? "reviewed"}`}
      {order.deliveryIssue.details && <p>{order.deliveryIssue.details}</p>}
    </div>}
    {activeOrder && !issueOpen && order.state !== "released" && order.state !== "refunded" && <>
      <div className="guest-accept-checks">
        <label className="check-line"><input type="checkbox" checked={satisfied} onChange={e => setSatisfied(e.target.checked)} />
          I received this item and it is satisfactory.</label>
        <label className="check-line"><input type="checkbox" checked={understandsPayout} onChange={e => setUnderstandsPayout(e.target.checked)} />
          I understand this releases the funds to the seller and cannot be undone.</label>
        <button type="button" className="button-gold" disabled={!satisfied || !understandsPayout || actionBusy}
          onClick={() => void runAction("receive")}>{actionBusy ? "Working…" : "Delivered and accepted"}</button>
      </div>
      <form className="form-stack guest-issue-form" onSubmit={reportIssue}>
        <label>Report a problem
          <select className="input-night" value={issueCategory} onChange={e => setIssueCategory(e.target.value)}>
            {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Details<textarea className="input-night" maxLength={2000} value={issueDetails} onChange={e => setIssueDetails(e.target.value)} /></label>
        <button type="submit" className="button-quiet" disabled={actionBusy}>Send to the app owner and hold funds</button>
      </form>
      <p className="order-meta">To message the seller through the app, create an account using the same verified email you used at checkout.</p>
    </>}
    {order.state === "released" && <p className="success-message">Delivery was accepted and the seller payout was released.</p>}
    {order.state === "refunded" && <p className="order-meta">This order was refunded. Check your original payment method for the refund.</p>}
    <div className="collection-header-actions">
      <Link href="/sign-up" className="button-gold">Create an app account</Link>
      <Link href="/sign-in" className="button-quiet">Sign in to an existing account</Link>
      <Link href="/listings" className="button-quiet">Back to marketplace</Link>
    </div>
    <p className="order-meta">To attach this order to your account, sign up with the same verified email used at checkout.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
