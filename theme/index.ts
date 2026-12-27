import { palettes } from './palettes';

/** Change this one word to recolor the whole app: cobalt, gallery, tangerine or wayfinder. */
const DEFAULT_PALETTE = 'cobalt';

// EXPO_PUBLIC_PALETTE previews another one without editing code.
const requested = process.env.EXPO_PUBLIC_PALETTE as keyof typeof palettes | undefined;

/** Screens use these tokens, never raw hex. See palettes.ts for what each is for. */
export const Colors = palettes[requested ?? DEFAULT_PALETTE] ?? palettes[DEFAULT_PALETTE];

export const Space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 36 } as const;

/** Corners stay tight: the shape language is tile, not pill. */
export const Radius = { sm: 6, md: 10, lg: 14 } as const;

export const Font = {
  regular: 'FamiljenGrotesk_400Regular',
  medium: 'FamiljenGrotesk_500Medium',
  semibold: 'FamiljenGrotesk_600SemiBold',
  bold: 'FamiljenGrotesk_700Bold',
} as const;

/** One hue that deepens as the score rises, so it never depends on telling red from green. */
export function scoreTone(score: number): { fill: string; text: string } {
  if (score >= 8) return { fill: Colors.primary, text: Colors.onPrimary };
  if (score >= 6.7) return { fill: Colors.mid, text: Colors.onMid };
  if (score >= 3.4) return { fill: Colors.tint, text: Colors.ink };
  return { fill: Colors.low, text: Colors.ink };
}
