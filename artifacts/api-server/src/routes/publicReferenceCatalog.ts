import { Router } from "express";
import { pool } from "@workspace/db";
import { GetReferenceCatalogAdditionsResponse } from "@workspace/api-zod";

const router = Router();

router.get("/collectors/reference-catalog/additions", async (_req, res): Promise<void> => {
  const { rows } = await pool.query(`SELECT id,category,name,year,resorts,location,release_date,release_status,reported_on,
    price,notes,image_url,image_credit,source_url,source_title
    FROM reference_catalog_additions ORDER BY created_at DESC,id`);
  res.json(GetReferenceCatalogAdditionsResponse.parse(rows.map(row => ({
    id: row.id,
    category: row.category,
    name: row.name,
    year: row.year,
    resorts: row.resorts,
    location: row.location,
    releaseDate: row.release_date,
    releaseStatus: row.release_status,
    reportedOn: row.reported_on,
    price: row.price,
    notes: row.notes,
    imageUrl: row.image_url,
    imageCredit: row.image_credit,
    sourceUrl: row.source_url,
    sourceTitle: row.source_title,
  }))));
});

export default router;
