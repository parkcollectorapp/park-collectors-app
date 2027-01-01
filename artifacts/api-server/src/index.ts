import { logger } from "./lib/logger";
import { syncAuthoritativeCatalog } from "./lib/catalogStartupSync";
import { initializeCollectorProfileDefaults } from "./lib/membershipEnrollment";
import { initializeStripe } from "./stripeClient";
import { applyApprovedCollectionTransfers } from "./lib/ownerCollectionTransfer";
import { applyApprovedAccountCleanups } from "./lib/approvedAccountCleanup";
import { startWelcomeWorker } from "./lib/memberWelcomes";
import { startAppFeedbackEmailWorker } from "./lib/appFeedbackEmails";
import { startMarketplaceEmailWorker } from "./lib/marketplaceEmails";
import { startOrderDeliveryWorker } from "./lib/orderDeliveryNotifications";
import { startMemberNotificationWorker } from "./lib/memberNotifications";
import { startReleaseRequestWorker } from "./lib/releaseRequestWorker";
import { initializeResellerListings } from "./lib/resellerListings";
import { initializeBucketAnnouncements } from "./lib/bucketAnnouncementMonitor";
import { initializeFigmentHolidayRelease } from "./lib/figmentHolidayRelease";
import { initializeChristmasTruckRequest } from "./lib/christmasTruckRequest";
import { initializeMickeyTrainRequest } from "./lib/mickeyTrainRequest";
import { initializeSantaMickeySipperRequest } from "./lib/santaMickeySipperRequest";
import { initializeToyStoryGingerbreadRequest } from "./lib/toyStoryGingerbreadRequest";
import { initializeOwnerListingPriceCorrections } from "./lib/ownerListingPriceCorrections";
import { initializePrintifyFulfillment } from "./lib/printify";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function start() {
  await initializeResellerListings();
  await initializePrintifyFulfillment();
  await initializeBucketAnnouncements();
  const catalog = await syncAuthoritativeCatalog();
  logger.info({ catalog }, "Authoritative catalog synchronized");
  await initializeCollectorProfileDefaults();
  const figmentRelease=await initializeFigmentHolidayRelease();
  logger.info({figmentRelease},"Owner-approved Figment preorder initialized");
  const christmasTruckRequest = await initializeChristmasTruckRequest();
  logger.info({ christmasTruckRequest }, "Owner-approved Christmas truck request initialized");
  const mickeyTrainRequest = await initializeMickeyTrainRequest();
  logger.info({ mickeyTrainRequest }, "Owner-approved Mickey train request initialized");
  const santaMickeySipperRequest = await initializeSantaMickeySipperRequest();
  logger.info({ santaMickeySipperRequest }, "Owner-approved Santa Mickey Sipper request initialized");
  const toyStoryGingerbreadRequest = await initializeToyStoryGingerbreadRequest();
  logger.info({ toyStoryGingerbreadRequest }, "Owner-approved Toy Story Gingerbread House request initialized");
  const collectionTransfers = await applyApprovedCollectionTransfers();
  logger.info({ collectionTransfers }, "Approved owner collection transfers checked");
  const accountCleanups = await applyApprovedAccountCleanups();
  logger.info({ accountCleanups }, "Approved duplicate account cleanup checked");
  await initializeStripe();
  await initializeOwnerListingPriceCorrections();
  // Importing routes starts the email worker. Do that only AFTER the atomic sync.
  const { default: app } = await import("./app");
  startWelcomeWorker();
  startAppFeedbackEmailWorker();
  startMarketplaceEmailWorker();
  startOrderDeliveryWorker();
  startMemberNotificationWorker();
  startReleaseRequestWorker();
  app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  });
}

start().catch(err => {
  logger.fatal({ err }, "Catalog startup sync failed; server not started");
  process.exit(1);
});
