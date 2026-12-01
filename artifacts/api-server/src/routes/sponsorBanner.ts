import { Router } from "express";
import { pool } from "@workspace/db";
import { currentUserId, getAdminEmail } from "../lib/collectorAccess";

const router = Router();
const publicPath = "/collectors/sponsor-banner";
const ownerPath = "/collectors/admin/sponsor-banner";
let tableReady: Promise<void> | undefined;
const defaultBanner = {
  headline: "Disney World Vacations",
  message: "Plan your Walt Disney World vacation with Here We Go Vacations.",
  imageUrl: "/sponsor/here-we-go-vacations.jpg",
  videoUrl: "/api/storage/public-objects/sponsor-videos/here-we-go-vacations-disney-world-720p.mp4",
  linkUrl: "https://www.herewegovacations.com/disney-family-trips",
  linkLabel: "Explore Disney trips",
  active: true,
};

type SponsorBanner = {
  headline: string;
  message: string;
  imageUrl: string;
  videoUrl: string;
  linkUrl: string;
  linkLabel: string;
  active: boolean;
};

function ensureTable(): Promise<void> {
  tableReady ??= pool.query(`
      CREATE TABLE IF NOT EXISTS owner_sponsor_banner (
        id text PRIMARY KEY CHECK (id = 'primary'),
        headline text NOT NULL DEFAULT '',
        message text NOT NULL DEFAULT '',
        image_url text NOT NULL DEFAULT '',
        link_url text NOT NULL DEFAULT '',
        link_label text NOT NULL DEFAULT 'Learn more',
        active boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `).then(async () => {
    await pool.query(`
      INSERT INTO owner_sponsor_banner
        (id, headline, message, image_url, link_url, link_label, active, updated_at)
      VALUES (
        'primary',
        'Disney World Vacations',
        'Plan your Walt Disney World vacation with Here We Go Vacations.',
        '/sponsor/here-we-go-vacations.jpg',
        'https://www.herewegovacations.com/disney-family-trips',
        'Explore Disney trips',
        true,
        now()
      )
      ON CONFLICT (id) DO NOTHING
    `);
  }).then(() => undefined).catch((error) => {
    tableReady = undefined;
    throw error;
  });
  return tableReady;
}

function validHttpsUrl(value: string): boolean {
  if (!value) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function validImageUrl(value: string): boolean {
  if (!value) return true;
  if (value.startsWith("/")) {
    return value.startsWith("/sponsor/") &&
      !value.startsWith("//") &&
      !value.includes("\\") &&
      !value.split("/").includes("..");
  }
  return validHttpsUrl(value);
}

function withSponsorVideo(value: Omit<SponsorBanner, "videoUrl"> | null) {
  if (!value) return null;
  const isHereWeGoAd = value.headline === defaultBanner.headline &&
    value.imageUrl === defaultBanner.imageUrl;
  return { ...value, videoUrl: isHereWeGoAd ? defaultBanner.videoUrl : "" };
}

function parseBanner(value: unknown): SponsorBanner | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  const fields = ["headline", "message", "imageUrl", "linkUrl", "linkLabel"] as const;
  if (fields.some((field) => typeof data[field] !== "string")) return null;
  if (typeof data.active !== "boolean") return null;
  const banner = Object.fromEntries(fields.map((field) => [field, (data[field] as string).trim()])) as Omit<SponsorBanner, "videoUrl" | "active">;
  if (banner.headline.length > 100 || banner.message.length > 220 ||
      banner.imageUrl.length > 2000 || banner.linkUrl.length > 2000 ||
      banner.linkLabel.length > 40) return null;
  if (!validImageUrl(banner.imageUrl) || !validHttpsUrl(banner.linkUrl)) return null;
  if (data.active && (!banner.headline ||
      (!banner.message && !banner.imageUrl) || !banner.linkUrl)) return null;
  return withSponsorVideo({ ...banner, active: data.active });
}

router.get(publicPath, async (_req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  await ensureTable();
  const { rows } = await pool.query(`
    SELECT headline, message, image_url AS "imageUrl", link_url AS "linkUrl",
      link_label AS "linkLabel", active
    FROM owner_sponsor_banner WHERE id='primary'
  `);
  res.json(withSponsorVideo(rows[0] ?? null));
});

router.put(ownerPath, async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const banner = parseBanner(req.body);
  if (!banner) {
    res.status(400).json({ error: "Enter valid banner text, an HTTPS destination, and an HTTPS or /sponsor/ image URL if used. A live banner needs a headline, content, and destination." });
    return;
  }
  await ensureTable();
  const { rows } = await pool.query(`
    INSERT INTO owner_sponsor_banner (id, headline, message, image_url, link_url, link_label, active, updated_at)
    VALUES ('primary', $1, $2, $3, $4, $5, $6, now())
    ON CONFLICT (id) DO UPDATE SET
      headline=EXCLUDED.headline, message=EXCLUDED.message, image_url=EXCLUDED.image_url,
      link_url=EXCLUDED.link_url, link_label=EXCLUDED.link_label,
      active=EXCLUDED.active, updated_at=now()
    RETURNING headline, message, image_url AS "imageUrl", link_url AS "linkUrl",
      link_label AS "linkLabel", active
  `, [banner.headline, banner.message, banner.imageUrl, banner.linkUrl,
    banner.linkLabel, banner.active]);
  res.json(withSponsorVideo(rows[0]));
});

export default router;
