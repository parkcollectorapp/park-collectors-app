import { Readable } from "node:stream";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq } from "drizzle-orm";
import { collectorProfilesTable, db } from "@workspace/db";
import { currentUserId } from "../lib/collectorAccess";
import { ObjectStorageService } from "../lib/objectStorage";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();
const publicSponsorVideos = [
  "sponsor-videos/here-we-go-vacations-disney-world-720p.mp4",
  "sponsor-videos/here-we-go-vacations-background.mp4",
] as const;

for (const videoPath of publicSponsorVideos) {
  router.get(
    `/storage/public-objects/${videoPath}`,
    async (_req: Request, res: Response) => {
    try {
      const file = await objectStorageService.searchPublicObject(videoPath);
      if (!file) {
        res.status(404).json({ error: "File not found" });
        return;
      }

      const response = await objectStorageService.downloadObject(file, 86400);
      res.status(response.status);
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.setHeader("Cache-Control", "public, max-age=86400");

      if (response.body) {
        Readable.fromWeb(
          response.body as ReadableStream<Uint8Array>,
        ).pipe(res);
      } else {
        res.end();
      }
    } catch (error) {
      _req.log.error({ err: error }, "Error serving public sponsor video");
      res.status(500).json({ error: "Failed to serve sponsor video" });
    }
    },
  );
}

router.get(
  "/storage/public-objects/*filePath",
  async (req: Request, res: Response) => {
    try {
      const userId = currentUserId(req);
      if (!userId) {
        res.status(401).json({ error: "Sign in is required." });
        return;
      }
      const [profile] = await db.select({ id: collectorProfilesTable.id })
        .from(collectorProfilesTable)
        .where(and(
          eq(collectorProfilesTable.id, userId),
          eq(collectorProfilesTable.groupConfirmed, true),
        ));
      if (!profile) {
        res.status(403).json({ error: "Complete your collector profile first." });
        return;
      }
      const rawPath = req.params.filePath;
      const filePath = Array.isArray(rawPath) ? rawPath.join("/") : rawPath;
      const file = await objectStorageService.searchPublicObject(filePath);
      if (!file) {
        res.status(404).json({ error: "File not found" });
        return;
      }

      const response = await objectStorageService.downloadObject(file, 86400);
      res.status(response.status);
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.setHeader("Cache-Control", "private, no-store");

      if (response.body) {
        Readable.fromWeb(
          response.body as ReadableStream<Uint8Array>,
        ).pipe(res);
      } else {
        res.end();
      }
    } catch (error) {
      req.log.error({ err: error }, "Error serving public bucket photo");
      res.status(500).json({ error: "Failed to serve bucket photo" });
    }
  },
);

export default router;
