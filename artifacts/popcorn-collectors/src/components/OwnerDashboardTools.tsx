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

export function OwnerDashboardTools({ ownerId }: { ownerId?: string }) {
  return (
    <>
      <OwnerAppFeedbackInbox ownerId={ownerId} />
      <ListingModeration />
      <OwnerMarketplaceOffers />
      <OwnerReleaseResearch ownerId={ownerId} />
      <OwnerSalesReports ownerId={ownerId} />
      <ListingWithdrawalReport ownerId={ownerId} />
      <MemberUsageReport ownerId={ownerId} />
      <AccountDeletionQueue ownerId={ownerId} />
      <OwnerMembers ownerId={ownerId} />
      <AdminOrders meId={ownerId} />
      <ContributionModeration />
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
