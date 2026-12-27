import { StyleSheet, Text, type TextProps } from 'react-native';

import { Colors, Font } from '@/theme';

type Variant = 'display' | 'title' | 'heading' | 'strong' | 'body' | 'meta' | 'metaStrong';
type Tone = 'ink' | 'soft' | 'faint' | 'aubergine' | 'onAubergine' | 'onAubergineSoft' | 'onPampas' | 'danger';

const TONES: Record<Tone, string> = {
  ink: Colors.ink,
  soft: Colors.inkSoft,
  faint: Colors.inkFaint,
  aubergine: Colors.aubergine,
  onAubergine: Colors.onAubergine,
  onAubergineSoft: Colors.onAubergineSoft,
  onPampas: Colors.onPampas,
  danger: Colors.danger,
};

interface TxtProps extends TextProps {
  variant?: Variant;
  tone?: Tone;
}

/** All text goes through here so the type scale stays a scale. */
export function Txt({ variant = 'body', tone = 'ink', style, ...rest }: TxtProps) {
  return (
    <Text
      accessibilityRole={variant === 'display' || variant === 'title' || variant === 'heading' ? 'header' : undefined}
      {...rest}
      style={[styles[variant], { color: TONES[tone] }, style]}
    />
  );
}

const styles = StyleSheet.create({
  display: { fontFamily: Font.bold, fontSize: 32, lineHeight: 36, letterSpacing: -0.6 },
  title: { fontFamily: Font.bold, fontSize: 24, lineHeight: 28, letterSpacing: -0.3 },
  heading: { fontFamily: Font.bold, fontSize: 18, lineHeight: 23 },
  strong: { fontFamily: Font.semibold, fontSize: 16, lineHeight: 21 },
  body: { fontFamily: Font.regular, fontSize: 16, lineHeight: 23 },
  meta: { fontFamily: Font.regular, fontSize: 14, lineHeight: 19 },
  metaStrong: { fontFamily: Font.semibold, fontSize: 14, lineHeight: 19 },
});
