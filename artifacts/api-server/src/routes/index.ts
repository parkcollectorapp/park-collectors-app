import { Router, type IRouter } from "express";
import healthRouter from "./health";
import collectorsRouter from "./collectors";
import bucketPhotosRouter from "./bucketPhotos";
import contributionsRouter from "./contributions";
import membershipRouter from "./membership";
import marketplaceRouter from "./marketplace";
import messagesRouter from "./messages";
import welcomeRouter from "./welcome";
import listingPhotosRouter from "./listingPhotos";
import memberTermsRouter from "./memberTerms";
import ownerSalesRouter from "./ownerSales";
import referralsRouter from "./referrals";
import notificationsRouter from "./notifications";
import memberUsageRouter from "./memberUsage";
import referenceCollectionsRouter from "./referenceCollections";
import releaseResearchRouter from "./releaseResearch";

const router: IRouter = Router();

router.use(healthRouter);
router.use(releaseResearchRouter);
router.use(memberTermsRouter);
router.use(ownerSalesRouter);
router.use(referralsRouter);
router.use(notificationsRouter);
router.use(memberUsageRouter);
router.use(referenceCollectionsRouter);
router.use(welcomeRouter);
router.use(listingPhotosRouter);
router.use(membershipRouter);
router.use(marketplaceRouter);
router.use(messagesRouter);
router.use(collectorsRouter);
router.use(bucketPhotosRouter);
router.use(contributionsRouter);

export default router;
