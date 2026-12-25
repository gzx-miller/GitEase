const platform =
  (navigator as Navigator & { userAgentData?: { platform?: string } })
    .userAgentData?.platform ??
  navigator.platform ??
  '';

export const IS_MAC = /mac/i.test(platform);

/**
 * Windows/Linux use Ctrl as the primary modifier; macOS uses Command.
 */
export function isPrimaryModifier(event: {
  ctrlKey: boolean;
  metaKey: boolean;
}): boolean {
  return IS_MAC ? event.metaKey : event.ctrlKey;
}
