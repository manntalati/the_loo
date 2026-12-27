import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { Colors, Font, Radius, Space } from '@/theme';

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
}

export function Field({ label, hint, error, style, ...input }: FieldProps) {
  return (
    <View style={styles.field}>
      <Txt variant="metaStrong">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={Colors.inkFaint}
        {...input}
        style={[styles.input, input.multiline && styles.multiline, !!error && styles.invalid, style]}
      />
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
  invalid: { borderColor: Colors.danger },
});
