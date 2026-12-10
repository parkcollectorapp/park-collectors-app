/**
 * Explicit owner-authorized snapshot generation, NOT a build/startup command.
 * Only catalog records are exported; never member accounts or private data.
 */
import { writeFile, mkdir } from "node:fs/promises";
import { db, bucketsTable, pool } from "@workspace/db";
import universalWorldwideCatalog from "../data/universalWorldwideCatalog.json";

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
  const elf = rows.find(row => row.id === "311");
  if (elf?.name !== "Mickey Elf" || elf.releaseHistory.length !== 3 ||
      ["256","259","311"].some(id => !elf.releaseHistory.some(release => release.id === id)))
    throw new Error("The owner-approved modern Mickey Elf merge must be applied before exporting.");
  const disney100 = rows.find(row => row.id === "188");
  if (disney100?.releaseHistory.length !== 2 ||
      ["188","189"].some(id => !disney100.releaseHistory.some(release => release.id === id)))
    throw new Error("The owner-approved Disney100 balloon merge must be applied before exporting.");
  const redTin = rows.find(row => row.id === "177");
  if (redTin?.name !== "Red Christmas Rotating Musical Tin" || redTin.releaseHistory.length !== 3 ||
      ["177","179","180"].some(id => !redTin.releaseHistory.some(release => release.id === id)))
    throw new Error("The owner-approved red musical tin merge must be applied before exporting.");
  const jack = rows.find(row => row.id === "148");
  if (jack?.releaseHistory.length !== 2 ||
      ["146","148"].some(id => !jack.releaseHistory.some(release => release.id === id)))
    throw new Error("The owner-approved Jack Skellington face merge must be applied before exporting.");
  const mummy = rows.find(row => row.id === "154");
  if (mummy?.releaseHistory.length !== 3 ||
      ["154","167","169"].some(id => !mummy.releaseHistory.some(release => release.id === id)))
    throw new Error("The owner-approved Mickey Mummy merge must be applied before exporting.");
  for (const [survivor, ids] of [["293", ["293", "301", "302"]], ["96", ["96", "98", "128"]]] as const) {
    const row = rows.find(row => row.id === survivor);
    if (row?.releaseHistory.length !== 3 || ids.some(id => !row.releaseHistory.some(release => release.id === id)))
      throw new Error(`Owner-approved merge ${survivor} must retain all three releases.`);
  }
  const records = rows.filter(row => !["3", "6", "10", "206", "256", "259", "189", "179", "180", "146", "167", "169", "322", "292", "77", "301", "302", "98", "128"].includes(row.id))
    .sort((a, b) => {
      const aNumber = Number(a.id);
      const bNumber = Number(b.id);
      if (Number.isFinite(aNumber) && Number.isFinite(bNumber)) return aNumber - bNumber;
      if (Number.isFinite(aNumber)) return -1;
      if (Number.isFinite(bNumber)) return 1;
      return a.id.localeCompare(b.id);
    })
    // These fields have independent authoritative bundles; avoid duplicating
    // their values in a catalog export.
    .map(({ originalPrice: _price, rareFact: _fact, behindBucketStory: _story, ...record }) => record);
  const universalIds = new Set(universalWorldwideCatalog.map(row => row.id));
  const baseRecords = records.filter(row => !universalIds.has(row.id));
  const universalRecords = records.filter(row => universalIds.has(row.id));
  if (baseRecords.length !== 366 || baseRecords.filter(row => row.imageUrl).length !== 350 ||
      universalRecords.length !== universalWorldwideCatalog.length ||
      universalRecords.filter(row => row.imageUrl).length !== universalWorldwideCatalog.length)
    throw new Error("Snapshot coverage does not match the approved catalog.");
  const directory = new URL("../data/", import.meta.url);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL("authoritativeCatalog.json", directory), JSON.stringify(baseRecords, null, 2) + "\n");
  await writeFile(new URL("universalWorldwideCatalog.json", directory), JSON.stringify(universalRecords, null, 2) + "\n");
  console.log(`Exported ${records.length} catalog records, ${records.filter(row => row.imageUrl).length} photos; no member data exported.`);
} finally {
  await pool.end();
}
