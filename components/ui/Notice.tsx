import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Txt } from '@/components/ui/Txt';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

const SHOWN_MS = 5000;

/** Says when something didn't save. Goes away by itself, or on tap. */
export function Notice() {
  const insets = useSafeAreaInsets();
  const { notice, dismissNotice } = useAppStore();

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(dismissNotice, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [notice, dismissNotice]);

  if (!notice) return null;
  return (
    <Pressable
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      onPress={dismissNotice}
      style={[styles.notice, { bottom: insets.bottom + 76 }]}
    >
      <Txt variant="strong" style={{ color: Colors.background }}>
        {notice}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  notice: {
    position: 'absolute',
    left: Space.lg,
    right: Space.lg,
    padding: Space.lg,
    borderRadius: Radius.md,
    backgroundColor: Colors.ink,
  },
});
