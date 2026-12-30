import { Txt } from '@/components/ui/Txt';
import { shortStatus } from '@/lib/hours';
import type { Bathroom } from '@/lib/types';
import { useOpenStatus } from '@/store/hours';

/** "Open", "Closes soon" or "Closed" at the start of a row's facts. Nothing when we don't know. */
export function OpenTag({ bathroom }: { bathroom: Bathroom }) {
  const status = useOpenStatus(bathroom);
  if (!status) return null;
  return (
    <Txt variant="metaStrong" tone={status.open ? 'primary' : 'soft'}>
      {shortStatus(status)} ·
    </Txt>
  );
}
