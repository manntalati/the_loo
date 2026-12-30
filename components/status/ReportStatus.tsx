import * as Haptics from 'expo-haptics';
import { StyleSheet, View } from 'react-native';

import { STATUS_ICON } from '@/components/status/StatusBanner';
import { Chip } from '@/components/ui/Chip';
import { Section } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { lifeText, STATUS_KINDS, STATUS_LABEL, type StatusKind } from '@/lib/status';
import { useAppStore } from '@/store/AppStore';
import { usePlaceStatus, useSayStatus, useStatusFailed } from '@/store/status';
import { Space } from '@/theme';

/** One tap to warn the next person. Tapping again takes it back. */
export function ReportStatus({ id }: { id: string }) {
  const { signedIn } = useAppStore();
  const list = usePlaceStatus(id);
  const failed = useStatusFailed();
  const sayStatus = useSayStatus();
  if (!signedIn) return null;

  const mine = list.filter((s) => s.mine).map((s) => s.kind);
  const tap = (kind: StatusKind) => {
    void sayStatus(id, kind, !mine.includes(kind));
    Haptics.selectionAsync().catch(() => {});
  };
  return (
    <Section title="Here right now?" hint="Warn the next person. Nobody sees it was you.">
      <View style={styles.chips}>
        {STATUS_KINDS.map((kind) => (
          <Chip key={kind} label={STATUS_LABEL[kind]} icon={STATUS_ICON[kind]} selected={mine.includes(kind)} onPress={() => tap(kind)} />
        ))}
      </View>
      {mine.length || failed ? (
        <Txt variant="meta" tone="soft" accessibilityLiveRegion="polite">
          {mine.length
            ? `Thanks. ${mine.length > 1 ? 'They go away by themselves' : `It goes away after ${lifeText(mine[0])}`} unless someone says it's still like this.`
            : "Couldn't check for warnings. We'll try again in a minute."}
        </Txt>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
});
