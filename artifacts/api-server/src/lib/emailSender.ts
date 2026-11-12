/** Keep app branding consistent while preserving the configured verified mailbox. */
export function appEmailSender(configured = process.env.POPCORN_RELEASES_FROM): string | undefined {
  const value = configured?.trim();
  if (!value) return undefined;
  const mailbox = value.match(/<([^<>]+)>$/)?.[1]?.trim() ?? value;
  if (!/^[^\s<>@]+@[^\s<>@]+$/.test(mailbox)) {
    throw new Error("App email sender must contain a valid mailbox.");
  }
  return `The Park Collectors App <${mailbox}>`;
}
