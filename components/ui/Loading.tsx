import { ActivityIndicator, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/Layout';
import type { View as Loaded } from '@/store/useView';
import { Colors, Space } from '@/theme';

const Spinner = () => (
  <View style={{ padding: Space.xl, alignItems: 'center' }}>
    <ActivityIndicator color={Colors.primary} accessibilityLabel="Loading" />
  </View>
);

/** In place of a list with nothing in it: still loading, couldn't load, or really empty. */
export function Nothing({ view, empty }: { view: Loaded; empty: React.ReactNode }) {
  if (view.loading) return <Spinner />;
  if (view.failed) {
    return <EmptyState title="Couldn't load this" body="Check your connection." action={{ label: 'Try again', onPress: view.retry }} />;
  }
  return empty;
}

/** Under a list that comes a page at a time. `button` is for lists that can't tell when you reach the end. */
export function MoreBelow({ view, button }: { view: Loaded; button?: boolean }) {
  if (view.loadingMore) return <Spinner />;
  if (!view.more || !(button || view.failed)) return null;
  return (
    <View style={{ padding: Space.lg, alignItems: 'center' }}>
      <Button small kind="outline" label={view.failed ? 'Try again' : 'Show more'} onPress={view.more} />
    </View>
  );
}
