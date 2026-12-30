import { Txt } from '@/components/ui/Txt';
import { shortStatus } from '@/lib/hours';
import { isShut } from '@/lib/status';
import type { Bathroom } from '@/lib/types';
import { useOpenStatus } from '@/store/hours';
import { usePlaceStatus } from '@/store/status';

/** "Open", "Closes soon" or "Closed" at the start of a row's facts. Nothing when we don't
 *  know, or when someone just said it's shut and the row warns about that already. */
export function OpenTag({ bathroom }: { bathroom: Bathroom }) {
  const status = useOpenStatus(bathroom);
  const shut = isShut(usePlaceStatus(bathroom.id));
  if (!status || shut) return null;
  return (
    <Txt variant="metaStrong" tone={status.open ? 'primary' : 'soft'}>
      {shortStatus(status)} ·
    </Txt>
  );
}
