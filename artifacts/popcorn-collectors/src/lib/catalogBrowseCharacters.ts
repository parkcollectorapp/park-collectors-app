type CharacterRecord = { name: string; characters: string[] };

// Display/filter aliases only: never rewrite the owner's stored catalog tags.
const mickey = /\bmickey\b/i;
const minnie = /\bminnie(?:\s+mouse)?\b/i;
const individualStarWarsGroups = new Set([
  'Jabba the Hutt', 'BDX-Droid', 'Tauntaun', 'TIE Fighter', 'AT-AT', 'Salvaged Protocol Droid',
  'Salvaged Clone Trooper Helmet', 'MSE-6 Mouse Droid', 'Han Solo',
]);
const starWars = /\b(?:star wars|darth vader|han solo|r2[- ]?d2|bb[- ]?8|tie fighter|at[- ]at|millennium falcon|mse[- ]?6|mouse droid|droid parts|jabba|stormtrooper|clone trooper|death star|protocol droid|bdx droid|grogu|baby yoda|yoda|chewbacca|boba fett|mandalorian|porg)\b/i;

export function catalogBrowseCharacters(record: CharacterRecord): string[] {
  const tags = catalogDisplayCharacterTags(record.characters);
  const namesAndTags = [record.name, ...record.characters].join(' ').replace(/[–—‑−]/g, '-');
  return [...new Set([
    ...(/\b(?:Red Christmas Rotating Musical Tin|Gold Musical Rotating Tin)\b/i.test(record.name) ? ['Christmas Musical Tins'] : []),
    ...(mickey.test(record.name) ? ['Mickey Mouse'] : []),
    ...(minnie.test(record.name) ? ['Minnie Mouse'] : []),
    ...tags.filter(tag => individualStarWarsGroups.has(tag)),
    ...(starWars.test(namesAndTags) ? ['Star Wars'] : []),
    ...tags,
  ])];
}

export function catalogDisplayCharacterTags(tags: string[] = []): string[] {
  return [...new Set(tags.map(tag => mickey.test(tag) ? 'Mickey Mouse' : minnie.test(tag) ? 'Minnie Mouse' : tag.trim()).filter(Boolean))];
}
