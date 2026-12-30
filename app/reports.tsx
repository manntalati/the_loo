import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { EmptyState, Screen } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { REPORT_REASONS, REPORT_TARGETS } from '@/constants/reports';
import { plural, timeAgo } from '@/lib/format';
import { openReports, resolveReport } from '@/lib/server';
import type { OpenReport } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

type Outcome = Parameters<typeof resolveReport>[1];

/** The queue of reported things, for moderators. The server refuses anyone else. */
export default function ReportsScreen() {
  const { isModerator, reloadQuietly } = useAppStore();
  const [reports, setReports] = useState<OpenReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setReports(await openReports());
      setError(null);
    } catch {
      setError("Couldn't load reports.");
    }
  }, []);

  useEffect(() => {
    if (isModerator) void load();
  }, [isModerator, load]);

  const resolve = async (report: OpenReport, outcome: Outcome) => {
    try {
      await resolveReport(report, outcome);
    } catch {
      setError("That didn't go through. Try again.");
      return;
    }
    // Suspending someone settles everything reported about them, so reload the lot.
    await load();
    reloadQuietly();
  };

  if (!isModerator) {
    return (
      <Screen>
        <EmptyState title="Moderators only" body="Nothing to see here." />
      </Screen>
    );
  }
  return (
    <Screen>
      {error ? (
        <View style={styles.group}>
          <Txt tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Txt>
          <Button small kind="outline" label="Reload" onPress={load} />
        </View>
      ) : null}
      {reports?.length === 0 ? <EmptyState title="All clear" body="Nothing is waiting for you." /> : null}
      {reports?.map((r) => <ReportCard key={`${r.type}-${r.targetId}`} report={r} onResolve={resolve} />)}
    </Screen>
  );
}

function ReportCard({ report, onResolve }: { report: OpenReport; onResolve: (r: OpenReport, o: Outcome) => Promise<void> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { label } = REPORT_TARGETS[report.type];
  const act = async (outcome: Outcome) => {
    setBusy(true);
    await onResolve(report, outcome);
    setBusy(false);
  };

  return (
    <View style={styles.card}>
      <Txt variant="strong">{report.reasons.map((r) => REPORT_REASONS[r]).join(', ')}</Txt>
      <Txt variant="meta" tone="soft">
        {plural(report.count, 'report')} about a {label}
        {report.author ? ` by ${report.author.name} (@${report.author.handle})` : ''}, {timeAgo(report.firstAt)}
      </Txt>
      {report.copy ? (
        <View style={styles.copy}>
          <Txt>{report.copy}</Txt>
        </View>
      ) : null}
      {report.photoUri ? <Image source={{ uri: report.photoUri }} style={styles.photo} accessibilityLabel="Reported photo" /> : null}
      {report.notes.map((note, i) => (
        <Txt key={i} variant="meta" tone="soft">
          Reporter said: {note}
        </Txt>
      ))}
      {confirming ? (
        <>
          <Txt>
            This erases everything {report.author?.name} has posted and locks the account. It can't be undone.
          </Txt>
          <Button kind="danger" label="Suspend account" busy={busy} onPress={() => act('suspended')} />
          <Button kind="outline" label="Cancel" disabled={busy} onPress={() => setConfirming(false)} />
        </>
      ) : (
        <>
          <View style={styles.actions}>
            <Button kind="outline" label="Leave it up" disabled={busy} onPress={() => act('dismissed')} style={styles.flex} />
            <Button
              label={report.type === 'profile' ? 'Clear it' : 'Remove it'}
              disabled={busy}
              onPress={() => act('removed')}
              style={styles.flex}
            />
          </View>
          {report.type === 'bathroom' ? (
            <>
              <Button kind="quiet" label="Change or remove its hours" disabled={busy} onPress={() => router.push(`/hours/${report.targetId}`)} />
              <Txt variant="meta" tone="soft">
                Removing takes the whole place off, for everyone.
              </Txt>
            </>
          ) : null}
          {report.type === 'profile' ? (
            <Txt variant="meta" tone="soft">
              Clearing takes off their photo and bio.
            </Txt>
          ) : null}
          {/* Whoever added a bathroom may not be the problem with it. */}
          {report.author && report.type !== 'bathroom' ? (
            <Button kind="outline" label="Suspend account" disabled={busy} onPress={() => setConfirming(true)} />
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: Space.sm, alignItems: 'flex-start' },
  card: { gap: Space.md, padding: Space.lg, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface },
  copy: { padding: Space.md, borderRadius: Radius.md, backgroundColor: Colors.sunken },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: Radius.md, backgroundColor: Colors.sunken },
  actions: { flexDirection: 'row', gap: Space.sm },
});
