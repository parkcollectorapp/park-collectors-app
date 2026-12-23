import { AccountDeletionQueue } from "./AccountDeletionQueue";
import { CatalogDiscoveryReview } from "./CatalogDiscoveryReview";
import { CatalogImportPanel } from "./CatalogImportPanel";
import { CombineDesigns } from "./CombineDesigns";
import { ContributionModeration } from "./ContributionModeration";
import { ListingModeration } from "./ListingModeration";
import { ListingWithdrawalReport } from "./ListingWithdrawalReport";
import { MemberUsageReport } from "./MemberUsage";
import { AdminOrders } from "./Marketplace";
import { OwnerMarketplaceOffers } from "./OwnerMarketplaceOffers";
import { OwnerReleaseResearch } from "./OwnerReleaseResearch";
import { OwnerSalesReports } from "./OwnerSalesReports";
import { OwnerMembers } from "./OwnerMembers";
import { ReferenceCatalogReports } from "./ReferenceCatalogReports";
import { OwnerAppFeedbackInbox } from "./OwnerAppFeedbackInbox";
import { OwnerSponsorBannerEditor } from "./SponsorBanner";

export function OwnerCatalogTools({ ownerId }: { ownerId?: string }) {
  return (
    <>
      <OwnerReleaseResearch ownerId={ownerId} />
      <section>
        <div className="title-block">
          <div>
            <div className="eyebrow">CATALOG MANAGEMENT</div>
            <h2 className="story">Catalog steward</h2>
          </div>
        </div>
        <CatalogImportPanel />
        <ReferenceCatalogReports ownerId={ownerId} />
        <CatalogDiscoveryReview />
        <CombineDesigns />
      </section>
    </>
  );
}

export function OwnerMemberTools({ ownerId }: { ownerId?: string }) {
  return (
    <>
      <OwnerMembers ownerId={ownerId} />
      <AccountDeletionQueue ownerId={ownerId} />
      <ContributionModeration />
    </>
  );
}

export function OwnerMarketplaceTools({ ownerId }: { ownerId?: string }) {
  return (
    <>
      <ListingModeration />
      <OwnerMarketplaceOffers />
      <AdminOrders meId={ownerId} />
    </>
  );
}

export function OwnerReportTools({ ownerId }: { ownerId?: string }) {
  return (
    <>
      <OwnerSalesReports ownerId={ownerId} />
      <ListingWithdrawalReport ownerId={ownerId} />
      <MemberUsageReport ownerId={ownerId} />
      <OwnerAppFeedbackInbox ownerId={ownerId} />
    </>
  );
}

export function OwnerSiteTools() {
  return <OwnerSponsorBannerEditor />;
}
