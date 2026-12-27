import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import { Colors, Radius, Space } from '@/theme';

type Kind = 'primary' | 'quiet' | 'outline' | 'light' | 'danger';

const KINDS: Record<Kind, { bg: string; fg: string; border: string }> = {
  primary: { bg: Colors.primary, fg: Colors.onPrimary, border: Colors.primary },
  quiet: { bg: Colors.tintWash, fg: Colors.primaryText, border: Colors.tintWash },
  outline: { bg: Colors.surface, fg: Colors.primaryText, border: Colors.line },
  danger: { bg: Colors.danger, fg: Colors.surface, border: Colors.danger },
  light: { bg: Colors.tint, fg: Colors.ink, border: Colors.tint },
};

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: Kind;
  icon?: IoniconName;
  disabled?: boolean;
  /** Working on it: shows a spinner and ignores taps. */
  busy?: boolean;
  /** Compact height for use inside rows. Still 44pt to touch. */
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, onPress, kind = 'primary', icon, disabled, busy, small, style }: ButtonProps) {
  const { bg, fg, border } = KINDS[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      hitSlop={small ? 6 : 0}
      style={({ pressed }) => [
        styles.button,
        small && styles.small,
        { backgroundColor: bg, borderColor: border },
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={fg} /> : null}
      {icon && !busy ? <Ionicons name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <Txt variant={small ? 'metaStrong' : 'strong'} numberOfLines={1} style={{ color: fg }}>
        {label}
      </Txt>
    </Pressable>
  );
}

interface IconButtonProps {
  icon: IoniconName;
  /** Read out by VoiceOver: icon buttons have no visible label. */
  label: string;
  onPress: () => void;
  color?: string;
  count?: number;
  selected?: boolean;
}

export function IconButton({ icon, label, onPress, color = Colors.ink, count, selected }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count}` : label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.icon, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={22} color={color} />
      {count ? (
        <View>
          <Txt variant="metaStrong" style={{ color }}>
            {count}
          </Txt>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.sm,
    paddingHorizontal: Space.lg,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  small: { minHeight: 36, paddingHorizontal: Space.md, borderRadius: Radius.sm, gap: 6 },
  icon: {
    minWidth: 44,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  pressed: { opacity: 0.65 },
  disabled: { opacity: 0.4 },
});
