// The Loo's palette comes from vintage bathroom suites: aubergine fixtures, pink
// wall tile, white porcelain, and pampas yellow. Each color has one job.
//
//   aubergine  you, your scores, primary actions
//   tile       selected and social states
//   pampas     paid placement and offers, and nothing else
//
// Screens use these tokens, never raw hex.

export const Colors = {
  porcelain: '#FCFAFB',
  surface: '#FFFFFF',
  sunken: '#F5EFF3',
  line: '#EADFE6',

  ink: '#2B1027',
  inkSoft: '#6B5566',
  inkFaint: '#7F6A7A',

  aubergine: '#4A1942',
  onAubergine: '#FFFFFF',
  onAubergineSoft: '#DCC3D4',
  aubergineLine: '#6E3C64',

  tile: '#F4C3CE',
  tileWash: '#FCEDF0',

  pampas: '#F3DC8F',
  pampasWash: '#FDF6DF',
  onPampas: '#4D3B00',

  danger: '#A8281F',
  scrim: 'rgba(43,16,39,0.45)',
} as const;

export const Space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 36 } as const;

/** Corners stay tight: the shape language is tile, not pill. */
export const Radius = { sm: 6, md: 10, lg: 14 } as const;

export const Font = {
  regular: 'FamiljenGrotesk_400Regular',
  medium: 'FamiljenGrotesk_500Medium',
  semibold: 'FamiljenGrotesk_600SemiBold',
  bold: 'FamiljenGrotesk_700Bold',
} as const;

/** One hue, darker is better, so score never depends on telling red from green. */
export function scoreTone(score: number): { fill: string; text: string } {
  if (score >= 8) return { fill: Colors.aubergine, text: Colors.onAubergine };
  if (score >= 6.7) return { fill: '#93406F', text: '#FFFFFF' };
  if (score >= 3.4) return { fill: Colors.tile, text: Colors.ink };
  return { fill: '#E6DCE3', text: Colors.ink };
}
