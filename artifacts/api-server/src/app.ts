import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import router from "./routes";
import { logger } from "./lib/logger";
import { WebhookHandlers } from "./webhookHandlers";
import publicMarketplaceRouter from "./routes/publicMarketplace";
import publicReferenceCatalogRouter from "./routes/publicReferenceCatalog";
import { stripeReady } from "./stripeClient";
import { collectorProfileAccess } from "./lib/collectorProfileAccess";
import { termsAccess } from "./middlewares/termsAccess";
import { memberSuspension } from "./middlewares/memberSuspension";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";
import { isAllowedCorsOrigin } from "./lib/corsPolicy";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(
  cors({
    credentials: true,
    origin(origin, callback) {
      callback(null, isAllowedCorsOrigin(origin));
    },
  }),
);
app.post("/api/stripe/webhook", express.raw({type:"application/json"}), async (req,res) => {
  const signature = req.get("stripe-signature");
  if (!signature) { res.status(400).json({error:"Missing stripe-signature."}); return; }
  if (!stripeReady()) { res.status(503).json({error:"Stripe is not ready."}); return; }
  try {
    await WebhookHandlers.processWebhook(req.body as Buffer,signature);
    res.json({received:true});
  } catch (error) {
    logger.warn({err:error},"Stripe webhook failed");
    res.status((error as {type?:string}).type === "StripeSignatureVerificationError" ? 400 : 500)
      .json({error:"Webhook could not be processed."});
  }
});
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

// Guest browsing and checkout must remain outside signed-in member gates.
app.use("/api/marketplace", publicMarketplaceRouter);
app.use("/api", publicReferenceCatalogRouter);
app.use("/api", memberSuspension, termsAccess, collectorProfileAccess, router);

export default app;
