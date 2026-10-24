/**
 * Explicit owner-authorized snapshot generation, NOT a build/startup command.
 * Only catalog records are exported; never member accounts or private data.
 */
import { writeFile, mkdir } from "node:fs/promises";
import { db, bucketsTable, pool } from "@workspace/db";

try {
  const rows = await db.select().from(bucketsTable);
  const originalIds = ["2", "3", "6", "10"];
  const primary = rows.find(row => row.id === "2")!;
  if (!primary) throw new Error("Surviving Mickey Ghost record 2 is missing.");
  const releases = originalIds.every(id => rows.some(row => row.id === id))
    ? originalIds.map(id => {
      const row = rows.find(row => row.id === id)!;
      return {
        id: row.id, name: row.name, year: row.year, releaseDate: row.releaseDate,
        destination: row.destination, park: row.park, notes: row.notes, datePrecision: row.datePrecision,
      };
    })
    : primary.releaseHistory;
  if (releases.length !== 4 || originalIds.some(id => !releases.some(release => release.id === id)))
    throw new Error("The four original Mickey Ghost releases must be preserved.");
  primary.name = "Mickey Ghost";
  primary.year = 2010;
  primary.owned = true;
  primary.seasons = [...new Set([...primary.seasons, "Halloween"])];
  primary.releaseHistory = releases;
  const records = rows.filter(row => !["3", "6", "10", "206"].includes(row.id))
    .sort((a, b) => Number(a.id) - Number(b.id));
  if (records.length !== 362 || records.filter(row => row.imageUrl).length !== 349)
    throw new Error("Snapshot coverage does not match the approved catalog.");
  const directory = new URL("../data/", import.meta.url);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL("authoritativeCatalog.json", directory), JSON.stringify(records, null, 2) + "\n");
  console.log("Exported 362 catalog records, 349 photos; no member data exported.");
} finally {
  await pool.end();
}
