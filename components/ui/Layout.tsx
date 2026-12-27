import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Eyes } from '@/components/ui/Eyes';
import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import { Colors, Space } from '@/theme';

/** Scrolling screen body with an optional pinned footer for the main action. */
export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 60 : 0}
    >
      <ScrollView
        style={styles.screen}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: footer ? Space.xl : insets.bottom + Space.xl }]}
      >
        {children}
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Space.lg) }]}>{footer}</View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** Title bar for the tab screens, which have no native header. */
export function TabHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + Space.sm }]}>
      {typeof title === 'string' ? <Txt variant="display">{title}</Txt> : title}
      <View style={styles.headerActions}>{children}</View>
    </View>
  );
}

export function Section({ title, hint, action, children }: {
  title: string;
  hint?: string;
  action?: { label: string; onPress: () => void };
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Txt variant="heading" style={styles.flex}>
          {title}
        </Txt>
        {action ? (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={action.onPress}>
            <Txt variant="metaStrong" tone="primary">
              {action.label}
            </Txt>
          </Pressable>
        ) : null}
      </View>
      {hint ? (
        <Txt variant="meta" tone="soft">
          {hint}
        </Txt>
      ) : null}
      {children}
    </View>
  );
}

export function EmptyState({ title, body, action }: {
  title: string;
  body: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.empty}>
      <Eyes size={34} color={Colors.tint} />
      <Txt variant="heading" style={styles.centered}>
        {title}
      </Txt>
      <Txt tone="soft" style={styles.centered}>
        {body}
      </Txt>
      {action ? <Button label={action.label} onPress={action.onPress} kind="quiet" style={styles.emptyButton} /> : null}
    </View>
  );
}

/** Full-width settings-style row that goes somewhere. */
export function LinkRow({ icon, title, detail, onPress, danger }: {
  icon: IoniconName;
  title: string;
  detail?: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && { backgroundColor: Colors.sunken }]}
    >
      <Ionicons name={icon} size={22} color={danger ? Colors.danger : Colors.primaryText} />
      <View style={styles.flex}>
        <Txt variant="strong" tone={danger ? 'danger' : 'ink'}>
          {title}
        </Txt>
        {detail ? (
          <Txt variant="meta" tone="soft">
            {detail}
          </Txt>
        ) : null}
      </View>
      {danger ? null : <Ionicons name="chevron-forward" size={18} color={Colors.inkFaint} />}
    </Pressable>
  );
}

export const Divider = () => <View style={styles.divider} />;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Space.lg, gap: Space.xl },
  footer: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    gap: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingBottom: Space.sm,
    backgroundColor: Colors.background,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginRight: -Space.sm },
  section: { gap: Space.md },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', gap: Space.md },
  empty: { alignItems: 'center', gap: Space.sm, paddingVertical: Space.xxl, paddingHorizontal: Space.xl },
  centered: { textAlign: 'center' },
  emptyButton: { marginTop: Space.sm },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    minHeight: 56,
    paddingVertical: Space.sm,
  },
  divider: { height: 1, backgroundColor: Colors.line },
});
