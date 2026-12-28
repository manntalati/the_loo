/**
 * Colors people can pick for their own profile. The same whatever the app's palette is.
 * Saved by name, so renaming one resets everyone who chose it.
 */
export const PROFILE_COLORS = {
  cocoa: { label: 'Cocoa', cover: '#CDAE92', deep: '#573628' },
  rose: { label: 'Rose', cover: '#E8BDB5', deep: '#8A3B3B' },
  apricot: { label: 'Apricot', cover: '#F0C8A0', deep: '#8A4A1C' },
  butter: { label: 'Butter', cover: '#EBD58F', deep: '#6B5210' },
  sage: { label: 'Sage', cover: '#BFCDA8', deep: '#47592F' },
  mint: { label: 'Mint', cover: '#B2D3C4', deep: '#23574A' },
  sky: { label: 'Sky', cover: '#B5CCDD', deep: '#2E5068' },
  lilac: { label: 'Lilac', cover: '#CDBEDD', deep: '#574173' },
} as const;

/** Initials and icons on a deep color. */
export const ON_DEEP = '#FFFBF5';

export type ProfileColor = keyof typeof PROFILE_COLORS;
export const PROFILE_COLOR_IDS = Object.keys(PROFILE_COLORS) as ProfileColor[];

/** What they picked, or one worked out from their id so it never changes. */
export function profileColor(user: { id: string; color?: string }): ProfileColor {
  if (user.color && user.color in PROFILE_COLORS) return user.color as ProfileColor;
  return PROFILE_COLOR_IDS[[...user.id].reduce((n, c) => n + c.charCodeAt(0), 0) % PROFILE_COLOR_IDS.length];
}
