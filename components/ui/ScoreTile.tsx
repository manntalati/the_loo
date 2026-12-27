import { StyleSheet, Text, View } from 'react-native';

import { formatScore } from '@/lib/format';
import { Colors, Font, scoreTone } from '@/theme';

interface ScoreTileProps {
  /** null draws an empty tile: nobody has ranked it. */
  score: number | null;
  size?: number;
}

/** A glazed square tile. The deeper the glaze, the better the bathroom. */
export function ScoreTile({ score, size = 46 }: ScoreTileProps) {
  const tone = score == null ? null : scoreTone(Number(score.toFixed(1)));
  return (
    <View
      accessible
      accessibilityLabel={score == null ? 'No score yet' : `Score ${formatScore(score)} out of 10`}
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: Math.round(size * 0.2) },
        tone ? { backgroundColor: tone.fill } : styles.empty,
      ]}
    >
      <Text
        allowFontScaling={false}
        style={[styles.text, { fontSize: size * 0.4, color: tone?.text ?? Colors.inkFaint }]}
      >
        {score == null ? '–' : formatScore(score)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center' },
  empty: { borderWidth: 1.5, borderColor: Colors.line, backgroundColor: Colors.surface },
  text: { fontFamily: Font.bold, fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
});
