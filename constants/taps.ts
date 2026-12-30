import type { IoniconName } from '@/constants/tags';
import type { Taps } from '@/lib/types';

/** What each visit is scored on, 1 to 5. The words say what the two ends mean. */
export const TAPS: { key: keyof Taps; label: string; short: string; low: string; high: string; icon: IoniconName }[] = [
  { key: 'clean', label: 'Cleanliness', short: 'Clean', low: 'Filthy', high: 'Spotless', icon: 'sparkles-outline' },
  { key: 'supplies', label: 'Supplies', short: 'Supplies', low: 'Nothing left', high: 'Fully stocked', icon: 'layers-outline' },
  { key: 'smell', label: 'Smell', short: 'Smell', low: 'Awful', high: 'Fresh', icon: 'flower-outline' },
  { key: 'privacy', label: 'Privacy', short: 'Privacy', low: 'Exposed', high: 'All yours', icon: 'lock-closed-outline' },
];
