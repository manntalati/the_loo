import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import type { User } from '@/lib/types';
import { Colors, Font } from '@/theme';
import { ON_DEEP, PROFILE_COLORS, profileColor } from '@/theme/profile';

/** Their photo, or initials on their color. */
export function Avatar({ user, size = 40 }: { user: User; size?: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (user.avatarUri && broken !== user.avatarUri) {
    return <Image source={{ uri: user.avatarUri }} style={[styles.photo, shape]} onError={() => setBroken(user.avatarUri!)} />;
  }
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <View style={[styles.circle, shape, { backgroundColor: PROFILE_COLORS[profileColor(user)].deep }]}>
      <Text allowFontScaling={false} style={{ fontFamily: Font.bold, fontSize: size * 0.38, color: ON_DEEP }}>
        {initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  photo: { backgroundColor: Colors.sunken },
});
