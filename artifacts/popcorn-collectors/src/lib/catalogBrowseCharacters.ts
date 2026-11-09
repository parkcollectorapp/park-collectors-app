type CharacterRecord = { name: string; characters: string[] };

// Display/filter aliases only: never rewrite the owner's stored catalog tags.
const mickey = /\bmickey\b/i;
const starWars = /\b(?:star wars|darth vader|han solo|r2[- ]?d2|bb[- ]?8|tie fighter|at[- ]at|millennium falcon|mse[- ]?6|mouse droid|droid parts|jabba|stormtrooper|clone trooper|death star|protocol droid|bdx droid|grogu|baby yoda|yoda|chewbacca|boba fett|mandalorian|porg)\b/i;

export function catalogBrowseCharacters(record: CharacterRecord): string[] {
  const tags = record.characters.map(tag => mickey.test(tag) ? 'Mickey Mouse' : tag.trim()).filter(Boolean);
  const namesAndTags = [record.name, ...record.characters].join(' ').replace(/[–—‑−]/g, '-');
  return [...new Set([
    ...(mickey.test(record.name) ? ['Mickey Mouse'] : []),
    ...tags.filter(tag => tag === 'Jabba the Hutt' || tag === 'BDX-Droid'),
    ...(starWars.test(namesAndTags) ? ['Star Wars'] : []),
    ...tags,
  ])];
}
