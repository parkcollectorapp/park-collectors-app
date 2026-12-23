import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bucket } from "@workspace/api-client-react";
import { catalogOptions, matchesCatalog, type CatalogFilters } from "./catalogFilters";
import catalog from "../../../api-server/src/data/authoritativeCatalog.json";
import { catalogSearchTerms } from "./catalogSearchTerms";
import { catalogCharacterGroups } from "./catalogCharacterGroups";
import { usThemeParkLocations } from "@workspace/api-zod/reference-catalog";

const bucket: Bucket = {
  id: "24", name: "Haunted Mansion Hatbox Ghost Mickey", year: 2014,
  releaseDate: "2014-09-01", destination: "Disneyland Resort", park: "Disneyland Park",
  notes: "", datePrecision: "day", verification: null, characters: [], seasons: [],
  festivals: [], owned: false, imageUrl: null, isNew: false,
  releases: [
    { id: "24", name: "Haunted Mansion Hatbox Ghost Mickey", year: 2014, releaseDate: "2014-09-01", destination: "Disneyland Resort", park: "Disneyland Park", notes: "", datePrecision: "day", verification: null, characters: [], seasons: [], festivals: [], owned: false, imageUrl: null },
    { id: "28", name: "Haunted Mansion Hatbox Ghost Mickey", year: 2014, releaseDate: "2014-10-27", destination: "Walt Disney World", park: "Magic Kingdom", notes: "", datePrecision: "day", verification: null, characters: [], seasons: [], festivals: [], owned: false, imageUrl: null },
  ],
};
const filters: CatalogFilters = { year: "", destination: "", park: "", character: "", season: "", festival: "" };

test("a grouped design remains searchable by its secondary park", () => {
  assert.equal(matchesCatalog(bucket, "Magic Kingdom", filters), true);
  assert.equal(matchesCatalog(bucket, "Hatbox", { ...filters, destination: "Walt Disney World" }), true);
  assert.equal(matchesCatalog(bucket, "", { ...filters, year: "2014", park: "Magic Kingdom" }), true);
});

test("filter choices include every release, not only the primary release", () => {
  assert.deepEqual(catalogOptions([bucket], "destination"), ["Disneyland Resort", "Walt Disney World"]);
  const parks = catalogOptions([bucket], "park");
  assert.ok(parks.includes("Disneyland Park"));
  assert.ok(parks.includes("Magic Kingdom"));
  for (const park of usThemeParkLocations) assert.ok(parks.includes(park));
});

test("the U.S. park popcorn records are cataloged and searchable by park", () => {
  for (const [id, name, park] of [
    ["us-ush-chucky-hhn-bucket-2026", "Hello Kitty Chucky Good Guys Popcorn Bucket", "Universal Studios Hollywood"],
    ["us-ush-hamikuma-hhn-bucket-2026", "HamiKuma Popcorn Bucket", "Universal Studios Hollywood"],
    ["us-dollywood-chapel-holiday-bucket-2026", "Robert F. Thomas Chapel Holiday Popcorn Bucket", "Dollywood Theme Park"],
    ["us-seaworld-orlando-rudolph-bucket-2026", "Rudolph the Red-Nosed Reindeer Snow Globe Popcorn Bucket", "SeaWorld Orlando"],
  ]) {
    const record = catalog.find(item => item.id === id);
    assert.ok(record, `Missing ${name}`);
    assert.equal(record.name, name);
    assert.equal(record.park, park);
    const item = { ...record, releases: [record], isNew: false } as unknown as Bucket;
    assert.equal(matchesCatalog(item, "", { ...filters, park }), true);
  }
});

test("multiple release filters must describe the same actual release", () => {
  assert.equal(matchesCatalog(bucket, "", { ...filters, destination: "Disneyland Resort", park: "Magic Kingdom" }), false);
});

test("year search and Year filter include every original and returning release of a grouped design", () => {
  const releases = catalog.filter(record => ["94", "117", "136", "234"].includes(record.id));
  assert.equal(releases.length, 4);
  const item = { ...releases[0], releases, isNew: false } as unknown as Bucket;
  for (const year of ["2019", "2020", "2021", "2024"]) {
    assert.equal(matchesCatalog(item, year, filters), true, year);
    assert.equal(matchesCatalog(item, "", { ...filters, year }), true, year);
    assert.ok(catalogOptions([item], "year").includes(year));
  }
  assert.equal(matchesCatalog(item, "2018", filters), false);
  assert.equal(matchesCatalog(item, "2024", { ...filters, year: "2019" }), false);
});

test("year search includes historical releases retained inside a physically combined bucket", () => {
  for (const record of catalog.filter(row => row.releaseHistory.length)) {
    const releases = record.releaseHistory.map(release => ({ ...record, ...release }));
    const item = { ...record, releases, isNew: false } as unknown as Bucket;
    for (const release of releases) {
      assert.equal(matchesCatalog(item, String(release.year), filters), true, `${record.name}: ${release.year}`);
      assert.equal(matchesCatalog(item, "", { ...filters, year: String(release.year) }), true);
    }
  }
});

test("a four-digit year must match an actual release, not a date mentioned in notes", () => {
  const item = structuredClone(bucket);
  item.releases[0].notes = "Inspired by a celebration in 1999";
  assert.equal(matchesCatalog(item, "1999", filters), false);
  assert.equal(matchesCatalog(item, "celebration in 1999", filters), true);
  item.releases[1].year = 2023;
  assert.equal(matchesCatalog(item, "2023", { ...filters, park: "Magic Kingdom" }), true);
  assert.equal(matchesCatalog(item, "2023", { ...filters, park: "Disneyland Park" }), false);
});

function catalogBucket(name: string): Bucket {
  const releases = catalog.filter(record => record.name === name);
  assert.ok(releases.length, `Missing actual catalog design: ${name}`);
  return { ...releases[0], releases, isNew: false } as unknown as Bucket;
}

test("catalog text search matches every query word regardless of order or intervening words", () => {
  const picnic = catalogBucket("Food & Wine Perfect Picnic Basket");
  assert.equal(matchesCatalog(picnic, "food and wine picnic", filters), true);
  assert.equal(matchesCatalog(picnic, "food and wine spaceship", filters), false);
  assert.equal(matchesCatalog(picnic, "picnic", filters), true);
  assert.equal(matchesCatalog(picnic, "Food & Wine Perfect Picnic Basket", filters), true);
});

test("all Chip and Dale designs share one group and retain character, year, park and season searches", () => {
  const records = catalog.filter(record => /\bchip\b.*\bdale\b/i.test(record.name));
  assert.equal(records.length, 8);
  const items = records.map(record => ({ ...record, releases: [record], isNew: false } as unknown as Bucket));
  const groups = catalogCharacterGroups(items);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].character, "Chip 'n' Dale");
  assert.equal(new Set(groups[0].buckets.map(item => item.id)).size, records.length);
  for (const item of items) {
    for (const query of ["chip", "dale", "Chip and Dale", String(item.year), item.park, ...item.seasons]) {
      assert.equal(matchesCatalog(item, query, filters), true, `${item.name}: ${query}`);
    }
    for (const character of ["Chip", "Dale", "Chip 'n' Dale"]) {
      assert.equal(matchesCatalog(item, "", { ...filters, character }), true);
    }
    assert.equal(matchesCatalog(item, "", { ...filters, year: String(item.year), park: item.park }), true);
    for (const season of item.seasons) {
      assert.equal(matchesCatalog(item, "", { ...filters, year: String(item.year), park: item.park, season }), true);
    }
  }
  const summer = items.find(item => item.id === "166")!;
  assert.equal(matchesCatalog(summer, "summer", filters), true);
  assert.equal(matchesCatalog(summer, "", { ...filters, season: "Christmas" }), false);
  for (const id of ["159", "228"]) {
    assert.ok(items.find(item => item.id === id)!.seasons.includes("Spring"));
  }
  assert.ok(items.find(item => item.id === "203")!.characters.includes("Donald Duck"));
  assert.equal(items.find(item => item.id === "63")!.characters.includes("Up"), false);
});

test("character and movie search covers the catalog's film and series families", () => {
  const examples: [string, string[]][] = [
    ["Mushu Drum", ["Mushu", "Mulan", "Dragon", "Shanghai Disneyland"]],
    ["Thumper Spring", ["Thumper", "Bambi"]],
    ["Powerline Max", ["Max Goof", "A Goofy Movie"]],
    ["Elliott Light-Up", ["Elliott", "Pete’s Dragon", "Elliot"]],
    ["Magic Key Dug", ["Dug", "Up"]],
    ["Scar", ["Scar", "The Lion King"]],
    ["Tow Mater", ["Mater", "Cars"]],
    ["Nick Wilde", ["Nick Wilde", "Zootopia", "Zootropolis"]],
    ["Hopps Family Farm Popcorn Cart", ["Judy Hopps", "Zootopia"]],
    ["Santa Sulley", ["Sulley", "Monsters Inc", "Monster's Inc"]],
    ["Ariel Seashell", ["Ariel", "The Little Mermaid"]],
    ["Tangled Lantern Light-Up", ["Rapunzel", "Tangled"]],
    ["Wish Valentino", ["Valentino", "Wish"]],
    ["Baymax & Mochi", ["Baymax", "Big Hero 6"]],
    ["Coco Guitar", ["Coco"]],
    ["Toy Story Bullseye", ["Bullseye", "Toy Story"]],
    ["Mr. Potato Head", ["Mr Potato Head", "Toy Story"]],
    ["Little Green Men", ["Little Green Alien", "Toy Story"]],
    ["Baby Groot Talking", ["Groot", "Guardians of the Galaxy"]],
    ["Spider-Man Three Faces", ["Spider Man", "Spider-Man", "Marvel"]],
    ["Vampire Stitch", ["Stitch", "Lilo & Stitch", "Lilo and Stitch"]],
    ["Zero", ["Zero", "The Nightmare Before Christmas", "Tim Burton"]],
    ["Scary Teddy Premium", ["Scary Teddy", "Nightmare Before Christmas"]],
    ["Headless Horseman", ["Headless Horseman", "Sleepy Hollow"]],
    ["Mr. Toad's Wild Ride", ["Mr Toad", "The Adventures of Ichabod and Mr. Toad"]],
    ["Prince Charming Regal Carrousel", ["Prince Charming", "Cinderella"]],
    ["Seven Dwarfs Mine Train Cart", ["Snow White", "Seven Dwarfs"]],
    ["Purple Evil Queen Cauldron", ["Evil Queen", "Snow White"]],
    ["Winnie the Pooh Hunny Pot", ["Winnie the Pooh"]],
    ["Dumbo with Timothy", ["Timothy Q Mouse", "Dumbo"]],
    ["Sam Eagle", ["Sam the Eagle", "The Muppets"]],
    ["MSE-6 Mouse Droid", ["Star Wars", "MSE 6"]],
    ["Star Wars R2-D2", ["R2D2", "R2-D2", "Star Wars"]],
    ["Chip 'n' Dale Teacup", ["Chip and Dale", "Chip n Dale"]],
    ["Mickey Ghost", ["Mickey Mouse"]],
    ["Steamboat Minnie Balloon", ["Minnie Mouse", "Steamboat Willie"]],
    ["Onward Guinevere Van", ["Onward", "Guinevere"]],
  ];
  for (const [name, queries] of examples) {
    for (const query of queries) {
      assert.equal(matchesCatalog(catalogBucket(name), query, filters), true, `${name}: ${query}`);
    }
  }
});

test("every stored bucket release is searchable by its original character tags, park and destination", () => {
  for (const release of catalog) {
    const item = { ...release, releases: [release], isNew: false } as unknown as Bucket;
    for (const query of [release.park, release.destination, ...release.characters]) {
      assert.equal(matchesCatalog(item, query, filters), true, `${release.name}: ${query}`);
    }
  }
});

test("search normalization preserves punctuation and spelling variants without changing grouping or filters", () => {
  for (const query of ["Monster’s Inc", "monsters inc", "MONSTER'S INC", "scream", "Hollywood Studios"]) {
    assert.equal(matchesCatalog(catalogBucket("Monsters, Inc. Scream Canister"), query, filters), true, query);
  }
  assert.equal(matchesCatalog(catalogBucket("Mushu Drum"), "Mulan", { ...filters, park: "Magic Kingdom" }), false);
  assert.equal(matchesCatalog(catalogBucket("Mushu Drum"), "Mulan", { ...filters, park: "Shanghai Disneyland" }), true);
  // Names like Light-Up and existing noisy tags must not infer a movie association.
  assert.deepEqual(catalogSearchTerms("30th Anniversary Happiness Year"), []);
  assert.equal(catalogSearchTerms("Mickey Light-Up Christmas Tree").join(" ").includes("Up"), false);
  assert.equal(catalogSearchTerms("Scary Teddy Premium").join(" ").includes("Lion King"), false);
});
