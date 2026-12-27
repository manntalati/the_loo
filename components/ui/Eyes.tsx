import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { Colors, Font } from '@/theme';

/** The two o's in "loo", having a look around. Our logo and our empty state. */
export function Eyes({ size = 40, color = Colors.primaryText }: { size?: number; color?: string }) {
  const eye = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: size * 0.19,
    borderColor: color,
  };
  const pupil = {
    width: size * 0.3,
    height: size * 0.3,
    borderRadius: size * 0.15,
    backgroundColor: color,
    marginLeft: size * 0.22,
    marginTop: size * 0.18,
  };
  return (
    <View style={[styles.row, { gap: size * 0.08 }]}>
      <View style={eye}>
        <View style={pupil} />
      </View>
      <View style={eye}>
        <View style={pupil} />
      </View>
    </View>
  );
}

export function Wordmark({ size = 30, color = Colors.primaryText }: { size?: number; color?: string }) {
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="The Loo" style={styles.word}>
      <Txt allowFontScaling={false} style={{ fontFamily: Font.bold, fontSize: size, lineHeight: size * 1.2, letterSpacing: -size * 0.03, color }}>
        the l
      </Txt>
      <View style={{ marginLeft: size * 0.04, marginBottom: size * 0.27 }}>
        <Eyes size={size * 0.56} color={color} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  word: { flexDirection: 'row', alignItems: 'flex-end' },
});
