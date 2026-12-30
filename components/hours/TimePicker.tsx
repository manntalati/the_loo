import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Choice } from '@/components/ui/Choice';
import { Txt } from '@/components/ui/Txt';
import { DAY, formatTime } from '@/lib/hours';
import { Colors, Radius, Space } from '@/theme';

const ROW = 56;

interface TimePickerProps {
  /** Which time this is, e.g. "Monday, opens at". */
  label: string;
  value: number;
  options: number[];
  onChange: (minutes: number) => void;
}

/** A time that opens a list to pick another from. */
export function TimePicker({ label, value, options, onChange }: TimePickerProps) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const list = useRef<ScrollViewInstance>(null);
  // Hours from the map can be on any minute. Start near them.
  const near = options.findIndex((m) => m >= value);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} ${formatTime(value)}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.time, pressed && { opacity: 0.65 }]}
      >
        <Txt variant="strong" tone="primary">
          {formatTime(value)}
        </Txt>
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={[styles.sheet, { paddingTop: insets.top + Space.sm }]}>
          <View style={styles.head}>
            <Txt variant="title" style={styles.flex}>
              {label}
            </Txt>
            <Button small kind="quiet" label="Cancel" onPress={() => setOpen(false)} />
          </View>
          <ScrollView
            ref={list}
            accessibilityRole="radiogroup"
            contentContainerStyle={{ paddingBottom: insets.bottom + Space.lg }}
            onContentSizeChange={() => list.current?.scrollTo({ y: ROW * Math.max(0, near - 3), animated: false })}
          >
            {options.map((minutes) => (
              <View key={minutes} style={styles.option}>
                <Choice
                  label={minutes > DAY ? `${formatTime(minutes)}, the next day` : formatTime(minutes)}
                  selected={minutes === value}
                  onPress={() => {
                    onChange(minutes);
                    setOpen(false);
                  }}
                />
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  time: {
    minHeight: 44,
    minWidth: 82,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Space.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  sheet: { flex: 1, backgroundColor: Colors.background },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 56, paddingHorizontal: Space.lg },
  option: { height: ROW, justifyContent: 'center', paddingHorizontal: Space.lg },
});
