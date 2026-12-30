import { useLocalSearchParams, useRouter } from 'expo-router';

import { Story } from '@/components/recap/Story';
import { EmptyState, Screen } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Nothing } from '@/components/ui/Loading';
import { localDay } from '@/lib/days';
import { recapIsOpen } from '@/lib/recap';
import { useRecap } from '@/store/recap';

/** Looking back on one of my years. Reached from the You tab. */
export default function RecapScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ year: string }>();
  const year = /^20\d\d$/.test(params.year) ? Number(params.year) : null;
  const open = year != null && recapIsOpen(year, localDay());
  const view = useRecap(open ? year : null);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/you'));

  if (view.data?.visits) return <Story recap={view.data} onClose={close} />;
  return (
    <Screen footer={<Button kind="outline" label="Close" onPress={close} />}>
      {open ? (
        <Nothing view={view} empty={<EmptyState title={`No visits in ${year}`} body="A year shows up here once you've ranked somewhere in it." />} />
      ) : (
        <EmptyState title="Nothing to look back on yet" body="Your year opens here on December 1." />
      )}
    </Screen>
  );
}
