import type { Bucket } from '@workspace/api-client-react';

export const OTHER_CHARACTERS = 'Other designs';

/** One card per design; filtering can bring a secondary character to the front. */
export function catalogCharacterGroups(buckets: Bucket[], selectedCharacter = '') {
  const groups = new Map<string, Bucket[]>();
  for (const bucket of buckets) {
    const characters = [...new Set([
      ...bucket.characters,
      ...bucket.releases.flatMap(release => release.characters),
    ].map(character => character.trim()).filter(Boolean))];
    const character = selectedCharacter && characters.includes(selectedCharacter)
      ? selectedCharacter : characters[0] || OTHER_CHARACTERS;
    const group = groups.get(character) ?? [];
    group.push(bucket);
    groups.set(character, group);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a === OTHER_CHARACTERS ? 1 : b === OTHER_CHARACTERS ? -1 : a.localeCompare(b))
    .map(([character, items]) => ({
      character,
      buckets: [...items].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    }));
}
