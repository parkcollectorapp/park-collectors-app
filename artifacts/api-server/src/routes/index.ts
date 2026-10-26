import { Router, type IRouter } from "express";
import healthRouter from "./health";
import collectorsRouter from "./collectors";
import bucketPhotosRouter from "./bucketPhotos";
import contributionsRouter from "./contributions";
import membershipRouter from "./membership";

const router: IRouter = Router();

router.use(healthRouter);
router.use(membershipRouter);
router.use(collectorsRouter);
router.use(bucketPhotosRouter);
router.use(contributionsRouter);

export default router;
