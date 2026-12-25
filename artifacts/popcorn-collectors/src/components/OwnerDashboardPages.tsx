import type { ReactNode } from "react";
import { Link } from "wouter";
import {
  getGetAdminStatsQueryKey,
  getGetMyProfileQueryKey,
  getGetSupportUnreadCountQueryKey,
  useGetAdminStats,
  useGetMyProfile,
  useGetSupportUnreadCount,
} from "@workspace/api-client-react";
import {
  BarChart3,
  BookOpen,
  CircleUserRound,
  LifeBuoy,
  LayoutDashboard,
  Megaphone,
  ShoppingBag,
  UsersRound,
} from "lucide-react";
import {
  OwnerCatalogTools,
  OwnerMarketplaceTools,
  OwnerMemberTools,
  OwnerReportTools,
  OwnerSiteTools,
} from "./OwnerDashboardTools";
import { OwnerSupportInbox } from "./Support";
import { OwnerReferrals } from "./OwnerReferrals";
import "./owner-dashboard-pages.css";

const sections = [
  { id: "overview", label: "Overview", href: "/admin", Icon: LayoutDashboard },
  { id: "catalog", label: "Catalog", href: "/admin/catalog", Icon: BookOpen },
  { id: "members", label: "Members", href: "/admin/members", Icon: CircleUserRound },
  { id: "marketplace", label: "Marketplace", href: "/admin/marketplace", Icon: ShoppingBag },
  { id: "reports", label: "Reports", href: "/admin/reports", Icon: BarChart3 },
  { id: "site", label: "Site", href: "/admin/site", Icon: Megaphone },
  { id: "support", label: "Support", href: "/admin/support", Icon: LifeBuoy },
  { id: "referrals", label: "Referrals", href: "/admin/referrals", Icon: UsersRound },
] as const;

function PageTitle({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="title-block owner-page-title">
      <div>
        <span className="eyebrow">OWNER'S DESK</span>
        <h1 className="story">{title}</h1>
        <p className="intro-copy">{detail}</p>
      </div>
    </div>
  );
}

export function OwnerDashboardNavigation({ active }: { active: string }) {
  const { data: profile } = useGetMyProfile({
    query: { queryKey: getGetMyProfileQueryKey(), retry: false },
  });
  const { data: unread } = useGetSupportUnreadCount({
    query: {
      queryKey: getGetSupportUnreadCountQueryKey(),
      enabled: Boolean(profile?.isAdmin),
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
    },
  });
  return (
    <nav className="owner-area-nav" aria-label="Owner dashboard sections">
      {sections.map(({ id, label, href, Icon }) => (
        <Link key={id} href={href} className={`owner-area-link${active === id ? " owner-area-link-active" : ""}`} aria-current={active === id ? "page" : undefined}>
          <Icon size={15} aria-hidden="true" />
          <span>{label}</span>
          {id === "support" && Number(unread?.unreadCount) > 0 && (
            <span className="owner-support-count" aria-label={`${unread?.unreadCount} unread support messages`}>
              {unread!.unreadCount > 99 ? "99+" : unread!.unreadCount}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

export function OwnerDashboardLayout({ active, children }: { active: string; children: ReactNode }) {
  const { data: profile, isLoading, isError } = useGetMyProfile({
    query: { queryKey: getGetMyProfileQueryKey(), retry: false },
  });
  if (isLoading) return <div className="loading-grid" role="status" aria-label="Checking owner access"><div className="skeleton skeleton-wide" /></div>;
  if (isError || !profile?.isAdmin) {
    return (
      <div className="empty-panel owner-access-error" role="alert">
        <h1 className="story">Owner access required</h1>
        <p>This area is available only to accounts the server recognizes as owners.</p>
      </div>
    );
  }
  return (
    <div className="owner-area">
      <OwnerDashboardNavigation active={active} />
      {children}
    </div>
  );
}

const dashboardCards = [
  { href: "/admin/catalog", title: "Catalog", detail: "Catalog imports, research, review, and design management." },
  { href: "/admin/members", title: "Members", detail: "Member accounts, contributions, and deletion requests." },
  { href: "/admin/marketplace", title: "Marketplace", detail: "Listing reviews, offers, and orders." },
  { href: "/admin/reports", title: "Reports", detail: "Sales, activity, listing withdrawals, and app feedback." },
  { href: "/admin/site", title: "Site settings", detail: "Manage the sponsor banner." },
  { href: "/admin/support", title: "Support inbox", detail: "Read and respond to member support requests." },
  { href: "/admin/referrals", title: "Referrals", detail: "See who invited new members and when they joined." },
] as const;

export function OwnerDashboardOverview() {
  const { data, isLoading, isError, refetch } = useGetAdminStats({
    query: { queryKey: getGetAdminStatsQueryKey() },
  });
  const { data: profile } = useGetMyProfile({
    query: { queryKey: getGetMyProfileQueryKey(), retry: false },
  });
  const { data: unread } = useGetSupportUnreadCount({
    query: {
      queryKey: getGetSupportUnreadCountQueryKey(),
      enabled: Boolean(profile?.isAdmin),
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      retry: false,
    },
  });
  return (
    <OwnerDashboardLayout active="overview">
      <PageTitle title="Owner dashboard" detail="A clear starting point for catalog, member, marketplace, reporting, and support work." />
      {isLoading ? <div className="loading-grid" role="status" aria-label="Loading owner overview"><div className="skeleton skeleton-wide" /><div className="skeleton" /><div className="skeleton" /></div>
        : isError || !data
          ? <div className="empty-panel" role="alert"><h2 className="story">Overview did not load</h2><p>The server could not load owner summary counts.</p><button className="button-quiet" type="button" onClick={() => void refetch()}>Try again</button></div>
          : <div className="owner-summary-grid">
              {[["Members", data.signups], ["Collected", data.ownedCount], ["Wishlisted", data.wishlistCount], ["Listings", data.listingCount]].map(([label, value]) => (
                <div className="stat-card surface" key={label}><span>{label}</span><strong>{value}</strong></div>
              ))}
              <Link href="/admin/support" className="stat-card surface owner-summary-support"><span>Unread support</span><strong>{unread?.unreadCount ?? 0}</strong></Link>
            </div>}
      <div className="owner-dashboard-cards">
        {dashboardCards.map(card => (
          <Link className="owner-dashboard-card surface" key={card.href} href={card.href}>
            <span className="eyebrow">{card.title === "Support inbox" ? "MEMBER HELP" : "OWNER TOOLS"}</span>
            <h2 className="story">{card.title}</h2>
            <p>{card.detail}</p>
            {card.href === "/admin/support" && <strong className="owner-dashboard-card-count">{unread?.unreadCount ?? 0} unread</strong>}
          </Link>
        ))}
      </div>
    </OwnerDashboardLayout>
  );
}

export function OwnerCatalogPage({ ownerId }: { ownerId?: string }) {
  return <OwnerDashboardLayout active="catalog"><PageTitle title="Catalog & releases" detail="Maintain the shared catalog and review release research." /><OwnerCatalogTools ownerId={ownerId} /></OwnerDashboardLayout>;
}

export function OwnerMembersPage({ ownerId }: { ownerId?: string }) {
  return <OwnerDashboardLayout active="members"><PageTitle title="Members" detail="Manage member accounts, contributions, and account deletion requests." /><OwnerMemberTools ownerId={ownerId} /></OwnerDashboardLayout>;
}

export function OwnerMarketplacePage({ ownerId }: { ownerId?: string }) {
  return (
    <OwnerDashboardLayout active="marketplace">
      <PageTitle title="Marketplace" detail="Review listings, offers, marketplace orders, and release requests." />
      <p className="owner-release-requests-link">
        <Link href="/release-requests" className="button-quiet">Release orders: pricing, cancellations &amp; refunds</Link>
      </p>
      <OwnerMarketplaceTools ownerId={ownerId} />
    </OwnerDashboardLayout>
  );
}

export function OwnerReportsPage({ ownerId }: { ownerId?: string }) {
  return <OwnerDashboardLayout active="reports"><PageTitle title="Reports" detail="Review marketplace earnings, activity, withdrawn listings, and member feedback." /><OwnerReportTools ownerId={ownerId} /></OwnerDashboardLayout>;
}

export function OwnerSitePage() {
  return <OwnerDashboardLayout active="site"><PageTitle title="Site settings" detail="Manage the public sponsor banner." /><OwnerSiteTools /></OwnerDashboardLayout>;
}

export function OwnerSupportPage() {
  return <OwnerDashboardLayout active="support"><PageTitle title="Member support" detail="Read messages sent by signed-in collectors." /><OwnerSupportInbox /></OwnerDashboardLayout>;
}

export function OwnerReferralsPage() {
  return <OwnerDashboardLayout active="referrals"><PageTitle title="Member referrals" detail="Review referral codes and the members who joined through them." /><OwnerReferrals /></OwnerDashboardLayout>;
}
