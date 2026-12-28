import { useState } from 'react';
import { RefreshControl } from 'react-native';

import { useAppStore } from '@/store/AppStore';
import { Colors } from '@/theme';

/** Pass the result to a list's refreshControl. Nothing to pull in the demo. */
export function usePullToRefresh() {
  const { hasServer, refresh } = useAppStore();
  const [refreshing, setRefreshing] = useState(false);
  if (!hasServer) return undefined;
  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };
  return <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} colors={[Colors.primary]} />;
}
