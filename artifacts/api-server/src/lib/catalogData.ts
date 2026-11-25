import baseCatalog from "../data/authoritativeCatalog.json";
import universalWorldwideCatalog from "../data/universalWorldwideCatalog.json";

const EXPECTED_WORLDWIDE_UNIVERSAL_RECORDS = 67;

if (
  universalWorldwideCatalog.length !== EXPECTED_WORLDWIDE_UNIVERSAL_RECORDS ||
  universalWorldwideCatalog.some((record) => !record.imageUrl) ||
  new Set(universalWorldwideCatalog.map((record) => record.id)).size !== EXPECTED_WORLDWIDE_UNIVERSAL_RECORDS
) {
  throw new Error("Worldwide Universal catalog data failed count, photo, or ID validation.");
}

const ids = new Set(baseCatalog.map((record) => record.id));
if (universalWorldwideCatalog.some((record) => ids.has(record.id))) {
  throw new Error("Worldwide Universal catalog IDs must not overlap the base catalog.");
}

const catalog = [...baseCatalog, ...universalWorldwideCatalog];
export default catalog;
