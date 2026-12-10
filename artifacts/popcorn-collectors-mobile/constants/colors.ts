/**
 * Semantic design tokens for the mobile app.
 *
 * These tokens mirror the naming conventions used in web artifacts (index.css)
 * so that multi-artifact projects share a cohesive visual identity.
 *
 * Replace the placeholder values below with values that match the project's
 * brand. If a sibling web artifact exists, read its index.css and convert the
 * HSL values to hex so both artifacts use the same palette.
 *
 * To add dark mode, add a `dark` key with the same token names.
 * The useColors() hook will automatically pick it up.
 */

const nightPalette = {
  text: '#f7f2e6',
  tint: '#f2d47f',
  background: '#0c0d22',
  foreground: '#f7f2e6',
  card: '#17172e',
  cardForeground: '#f7f2e6',
  primary: '#f2d47f',
  primaryForeground: '#17152d',
  secondary: '#302a5a',
  secondaryForeground: '#f7f2e6',
  muted: '#262641',
  mutedForeground: '#b8b5ca',
  accent: '#332d61',
  accentForeground: '#f7f2e6',
  destructive: '#d95563',
  destructiveForeground: '#ffffff',
  border: '#79663b',
  input: '#1c1c36',
};

const colors = {
  light: nightPalette,
  dark: nightPalette,
  radius: 16,
};

export default colors;
