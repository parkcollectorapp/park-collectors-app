import { Router, type IRouter } from "express";
import healthRouter from "./health";
import collectorsRouter from "./collectors";

const router: IRouter = Router();

router.use(healthRouter);
router.use(collectorsRouter);

export default router;
