import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import { plural, timeAgo } from '@/lib/format';
import { isShut, STATUS_LABEL, type PlaceStatus, type StatusKind } from '@/lib/status';
import { useAppStore } from '@/store/AppStore';
import { saidAt, useClock, usePlaceStatus, useSayStatus } from '@/store/status';
import { Colors, Radius, Space } from '@/theme';

export const STATUS_ICON: Record<StatusKind, IoniconName> = {
  closed: 'close-circle-outline',
  broken: 'construct-outline',
  paper: 'layers-outline',
  line: 'people-outline',
};

/** At the top of a bathroom's page: what's wrong there right now, and whether it still is. */
export function StatusBanner({ id }: { id: string }) {
  const page = useRef({ openedAt: Date.now(), shown: new Set<StatusKind>() }).current;
  // One I've just reported shows here next time. Now it would push the page down under my finger.
  const list = usePlaceStatus(id).filter((s) => page.shown.has(s.kind) || !(s.mine && s.people === 1 && saidAt(id, s.kind) > page.openedAt));
  for (const s of list) page.shown.add(s.kind);
  useClock(list.length > 0);
  if (list.length === 0) return null;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.banner, isShut(list) && styles.shut]}>
      {list.map((status) => (
        <Warning key={status.kind} id={id} status={status} />
      ))}
    </View>
  );
}

function Warning({ id, status }: { id: string; status: PlaceStatus }) {
  const { signedIn } = useAppStore();
  const sayStatus = useSayStatus();
  const { kind, people, mine, doubted } = status;
  const when = timeAgo(new Date(status.at).toISOString());
  const who = people > 1 ? `${plural(people, 'person', 'people')} said so, last ${when}` : mine ? `You said so ${when}` : `Someone said so ${when}`;
  const doubt = !doubted ? '' : mine === false ? ". You said it's fine now. If one more person does, this goes away." : ". Someone says it's fine now.";
  const say = (still: boolean) => {
    void sayStatus(id, kind, still);
    Haptics.selectionAsync().catch(() => {});
  };
  return (
    <View style={styles.warning}>
      <View style={styles.row}>
        <Ionicons name={STATUS_ICON[kind]} size={24} color={isShut([status]) ? Colors.danger : Colors.primaryText} />
        <View style={styles.flex}>
          <Txt variant="heading" tone={isShut([status]) ? 'danger' : 'ink'}>
            {STATUS_LABEL[kind]}
          </Txt>
          <Txt variant="meta" tone="soft">
            {who}
            {doubt}
          </Txt>
        </View>
      </View>
      {signedIn ? (
        <View style={styles.row}>
          <Button small kind="outline" label="Still like this" onPress={() => say(true)} style={styles.button} />
          {mine === false && doubted ? null : <Button small kind="outline" label="It's fine now" onPress={() => say(false)} style={styles.button} />}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { padding: Space.lg, gap: Space.lg, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.tint, backgroundColor: Colors.tintWash },
  shut: { borderColor: Colors.danger },
  warning: { gap: Space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  flex: { flex: 1 },
  button: { flex: 1, minHeight: 44 },
});
