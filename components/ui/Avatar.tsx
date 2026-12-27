import { StyleSheet, Text, View } from 'react-native';

import type { User } from '@/lib/types';
import { Colors, Font } from '@/theme';

const TONES = [
  [Colors.tint, Colors.ink],
  [Colors.primary, Colors.onPrimary],
  [Colors.mid, Colors.onMid],
  [Colors.low, Colors.ink],
] as const;

/** Initials on a color picked from the person's id, so it never changes. */
export function Avatar({ user, size = 40 }: { user: User; size?: number }) {
  const [bg, fg] = TONES[[...user.id].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length];
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <View
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}
    >
      <Text allowFontScaling={false} style={{ fontFamily: Font.bold, fontSize: size * 0.38, color: fg }}>
        {initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({ circle: { alignItems: 'center', justifyContent: 'center' } });
