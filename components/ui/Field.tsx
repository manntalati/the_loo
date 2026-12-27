import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { Colors, Font, Radius, Space } from '@/theme';

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
}

export function Field({ label, hint, error, style, secureTextEntry, ...input }: FieldProps) {
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.field}>
      <Txt variant="metaStrong">{label}</Txt>
      <View>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={Colors.inkFaint}
          {...input}
          secureTextEntry={secureTextEntry && !revealed}
          style={[
            styles.input,
            input.multiline && styles.multiline,
            secureTextEntry && styles.withToggle,
            !!error && styles.invalid,
            style,
          ]}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            onPress={() => setRevealed((v) => !v)}
            style={styles.toggle}
          >
            <Ionicons name={revealed ? 'eye-off-outline' : 'eye-outline'} size={20} color={Colors.inkSoft} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Txt variant="meta" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Txt>
      ) : hint ? (
        <Txt variant="meta" tone="faint">
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: {
    minHeight: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
    paddingHorizontal: Space.md,
    paddingVertical: Space.md,
    fontFamily: Font.regular,
    fontSize: 16,
    color: Colors.ink,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  withToggle: { paddingRight: 52 },
  toggle: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  invalid: { borderColor: Colors.danger },
});
