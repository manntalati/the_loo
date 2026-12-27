import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Txt } from '@/components/ui/Txt';
import { ME } from '@/data/mock';
import { codeStatus } from '@/lib/codes';
import { timeAgo } from '@/lib/format';
import type { Bathroom } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Font, Radius, Space } from '@/theme';

/** The door code for one bathroom: open for Plus, covered for everyone else. */
export function CodeCard({ bathroom }: { bathroom: Bathroom }) {
  const router = useRouter();
  const { codeFor, canSeeCode, voteCode } = useAppStore();
  const code = codeFor(bathroom.id);

  if (bathroom.codeOptOut) {
    return (
      <View style={styles.plain}>
        <Txt variant="strong">Ask the staff for the code</Txt>
        <Txt variant="meta" tone="soft">
          This place asked us not to share it.
        </Txt>
      </View>
    );
  }

  if (!code) {
    return (
      <View style={styles.plain}>
        <Txt variant="strong">Nobody has added the code yet</Txt>
        <Txt variant="meta" tone="soft">
          Been here? Add it for the next person.
        </Txt>
        <Button small kind="quiet" label="Add the code" onPress={() => router.push(`/code/${bathroom.id}`)} style={styles.start} />
      </View>
    );
  }

  const status = codeStatus(code);
  const freshness = status.reliable
    ? `Worked ${timeAgo(status.confirmedAt)}`
    : 'Recent visitors say this stopped working';

  if (!canSeeCode(code)) {
    return (
      <View style={styles.dark}>
        <View accessible accessibilityLabel="Door code hidden" style={styles.digits}>
          {Array.from({ length: 4 }, (_, i) => (
            <View key={i} style={[styles.digit, styles.covered]}>
              <Ionicons name="lock-closed" size={16} color={Colors.onAubergineSoft} />
            </View>
          ))}
        </View>
        <Txt variant="meta" tone="onAubergineSoft">
          {freshness}
        </Txt>
        <Button kind="light" label="See the code with Plus" onPress={() => router.push('/plus')} />
      </View>
    );
  }

  const myVote = code.votes.find((v) => v.userId === ME);
  const vote = (worked: boolean) => {
    voteCode(code.id, worked);
    Haptics.selectionAsync().catch(() => {});
  };

  return (
    <View style={styles.dark}>
      <View accessible accessibilityLabel={`Door code ${[...code.code].join(' ')}`} style={styles.digits}>
        {[...code.code].map((digit, i) => (
          <View key={i} style={styles.digit}>
            <Txt allowFontScaling={false} style={styles.digitText}>
              {digit}
            </Txt>
          </View>
        ))}
      </View>
      <Txt variant="meta" tone="onAubergineSoft">
        {freshness}
      </Txt>
      <View style={styles.votes}>
        <VoteButton label="It worked" selected={myVote?.worked === true} onPress={() => vote(true)} />
        <VoteButton label="It didn't" selected={myVote?.worked === false} onPress={() => vote(false)} />
        <VoteButton label="New code" onPress={() => router.push(`/code/${bathroom.id}`)} />
      </View>
    </View>
  );
}

function VoteButton({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.vote, selected && styles.voteSelected, pressed && { opacity: 0.65 }]}
    >
      <Txt variant="metaStrong" tone={selected ? 'ink' : 'onAubergine'}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  plain: { padding: Space.lg, gap: Space.xs, borderRadius: Radius.lg, backgroundColor: Colors.tileWash },
  start: { alignSelf: 'flex-start', marginTop: Space.sm, backgroundColor: Colors.surface, borderColor: Colors.tile },
  dark: { padding: Space.lg, gap: Space.md, borderRadius: Radius.lg, backgroundColor: Colors.aubergine },
  digits: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  digit: {
    width: 46,
    height: 54,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.tile,
  },
  covered: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: Colors.aubergineLine },
  digitText: { fontFamily: Font.bold, fontSize: 28, lineHeight: 34, fontVariant: ['tabular-nums'] },
  votes: { flexDirection: 'row', gap: Space.sm },
  vote: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.aubergineLine,
  },
  voteSelected: { backgroundColor: Colors.tile, borderColor: Colors.tile },
});
