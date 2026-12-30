import { Ionicons } from '@expo/vector-icons';

import { Txt } from '@/components/ui/Txt';
import { Colors } from '@/theme';

/** Goes at the end of a line about my own visit that nobody else can see. */
export function OnlyMeMark() {
  return (
    <Txt variant="meta" tone="soft">
      {' · '}
      <Ionicons name="lock-closed" size={12} color={Colors.inkSoft} aria-hidden /> Only me
    </Txt>
  );
}
