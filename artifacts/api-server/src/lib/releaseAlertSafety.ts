// Names are not reliable physical-design identity. Only an explicit owner
// decision for the exact reviewed release group authorizes an email.
export function hasCurrentNewDesignConfirmation(
  delivery: {
    newDesignConfirmedAt: Date | null;
    newDesignConfirmedBy: string | null;
    confirmedDesignReleaseIds: string[] | null;
  },
  design: { releases: { id: string }[] } | undefined,
): boolean {
  if (!delivery.newDesignConfirmedAt || !delivery.newDesignConfirmedBy ||
      !delivery.confirmedDesignReleaseIds?.length || !design) return false;
  const confirmed = new Set(delivery.confirmedDesignReleaseIds);
  return confirmed.size === design.releases.length &&
    design.releases.every((release) => confirmed.has(release.id));
}
