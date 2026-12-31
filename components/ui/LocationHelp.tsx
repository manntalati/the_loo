import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Txt } from '@/components/ui/Txt';
import { LOCATION_HELP, openLocationSettings } from '@/lib/findMe';
import { useLocation } from '@/store/LocationContext';
import { Colors, Radius, Space } from '@/theme';

/** Says why we couldn't find them, and what to do about it. Nothing when there's no problem. */
export function LocationHelp() {
  const { status, locate } = useLocation();
  if (status !== 'blocked' && status !== 'off' && status !== 'lost') return null;
  // Asking again does nothing once a phone has been told no. Only Settings can change it.
  const settings = status === 'lost' ? null : openLocationSettings;
  return (
    <View style={styles.box}>
      <Txt accessibilityLiveRegion="polite">{LOCATION_HELP[status]}</Txt>
      <Button
        small
        icon={settings ? 'settings-outline' : 'refresh'}
        label={settings ? 'Open Settings' : 'Try again'}
        onPress={settings ?? locate}
        style={styles.action}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: Space.md,
    marginBottom: Space.md,
    padding: Space.lg,
    borderRadius: Radius.lg,
    backgroundColor: Colors.sunken,
  },
  action: { alignSelf: 'flex-start' },
});
