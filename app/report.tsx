import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Choice } from '@/components/ui/Choice';
import { Field } from '@/components/ui/Field';
import { Divider, EmptyState, Screen, Section } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { REPORT_REASONS, REPORT_TARGETS } from '@/constants/reports';
import type { ReportReason, ReportTarget } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Space } from '@/theme';

/** Report something, or block whoever posted it. */
export default function ReportScreen() {
  const router = useRouter();
  const { type, id, by } = useLocalSearchParams<{ type: ReportTarget; id: string; by?: string }>();
  const { meId, user, report, block, hasServer, reportedIds } = useAppStore();
  // Kept from when this opened: reporting or blocking hides them from the store.
  const [author] = useState(() => (by && by !== meId ? user(by) : undefined));
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'report' | 'block' | null>(null);
  const [reported, setReported] = useState(() => reportedIds.includes(id));
  const [blocked, setBlocked] = useState(false);
  const target = REPORT_TARGETS[type];

  if (!target || !id) {
    return (
      <Screen>
        <EmptyState title="Nothing to report" body="Go back and try again from the post itself." />
      </Screen>
    );
  }

  const send = async () => {
    if (!reason) return;
    setBusy('report');
    setReported(await report(type, id, reason, note.trim() || undefined));
    setBusy(null);
  };
  const blockThem = async () => {
    if (!author) return;
    setBusy('block');
    setBlocked(await block(author));
    setBusy(null);
  };

  return (
    <Screen
      footer={
        reported ? (
          <Button label="Done" onPress={() => router.back()} />
        ) : (
          <Button label="Send report" onPress={send} disabled={!reason || busy != null} busy={busy === 'report'} />
        )
      }
    >
      {reported ? (
        <View style={styles.group} accessibilityLiveRegion="polite">
          <Txt variant="title">Thanks for telling us</Txt>
          <Txt tone="soft">
            {hasServer ? "We'll look at it. " : ''}
            {type === 'bathroom' || type === 'profile' ? '' : "You won't see it again. "}
            {author ? "They aren't told who reported them." : ''}
          </Txt>
        </View>
      ) : (
        <>
          <Section title={`What's wrong with this ${target.label}?`}>
            <View accessibilityRole="radiogroup" style={styles.group}>
              {target.reasons.map((r) => (
                <Choice key={r} label={REPORT_REASONS[r]} selected={reason === r} onPress={() => setReason(r)} />
              ))}
            </View>
          </Section>
          <Field label="Anything else we should know (optional)" value={note} onChangeText={setNote} maxLength={500} multiline />
        </>
      )}
      {author ? (
        <View style={styles.group}>
          <Divider />
          {blocked ? (
            <Txt accessibilityLiveRegion="polite">
              {author.name} is blocked. You can undo it in Settings.
            </Txt>
          ) : (
            <>
              <Txt tone="soft">
                Blocking hides you from each other everywhere on The Loo. They aren't told.
              </Txt>
              <Button kind="outline" label={`Block ${author.name}`} onPress={blockThem} disabled={busy != null} busy={busy === 'block'} />
            </>
          )}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { gap: Space.sm } });
