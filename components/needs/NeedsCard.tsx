import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Divider, Section } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { amenityById } from '@/constants/tags';
import { answerFor, because, needName, type Answer, type Known, type Need } from '@/lib/needs';
import type { Bathroom } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useNeeds } from '@/store/needs';
import { Colors, Radius, Space } from '@/theme';

const SAYS: Record<Answer, string> = { yes: 'Yes', no: 'No', unknown: 'Not confirmed' };

/** On a bathroom's page: each of my needs, and a quick way to say whether it has them. */
export function NeedsCard({ bathroom, stats }: { bathroom: Bathroom; stats: Known }) {
  const router = useRouter();
  const { signedIn } = useAppStore();
  const { needs, answersFor, loadAnswers, answer } = useNeeds();
  const { id } = bathroom;
  const asking = signedIn && needs.length > 0;
  useEffect(() => {
    if (asking) void loadAnswers(id);
  }, [asking, id, loadAnswers]);

  if (needs.length === 0) return null;
  const mine = answersFor(id);
  return (
    <Section
      title="What you need"
      hint="Only you see this list. If you've been here, say what it has. We count your answer and never show who gave it."
      action={{ label: 'Edit', onPress: () => router.push('/needs') }}
    >
      <View style={styles.card}>
        {needs.map((need, i) => {
          const tag = amenityById.get(need)!;
          const known = answerFor(need, stats);
          const why = because(need, bathroom, stats);
          return (
            <View key={need}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.need}>
                <Ionicons name={tag.icon} size={20} color={Colors.primaryText} />
                <View style={styles.flex}>
                  <Txt>{tag.label}</Txt>
                  <Txt variant="metaStrong" tone={known === 'yes' ? 'primary' : 'ink'}>
                    {SAYS[known]}
                  </Txt>
                  {why ? (
                    <Txt variant="meta" tone="soft">
                      {why}
                    </Txt>
                  ) : null}
                </View>
                {[true, false].map((has) => (
                  <Say
                    key={String(has)}
                    has={has}
                    need={need}
                    chosen={mine[need] === has}
                    onPress={() => (signedIn ? void answer(id, need, has) : router.push('/welcome'))}
                  />
                ))}
              </View>
            </View>
          );
        })}
      </View>
    </Section>
  );
}

function Say({ has, need, chosen, onPress }: { has: boolean; need: Need; chosen: boolean; onPress: () => void }) {
  const name = needName(need);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={has ? `Yes, ${name} here` : `No ${name} here`}
      aria-checked={chosen}
      onPress={onPress}
      style={({ pressed }) => [styles.say, chosen && styles.chosen, pressed && { opacity: 0.65 }]}
    >
      <Txt variant="metaStrong" tone={chosen ? 'onPrimary' : 'ink'}>
        {has ? 'Yes' : 'No'}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { paddingHorizontal: Space.lg, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface },
  need: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.md },
  say: {
    minWidth: 48,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  chosen: { backgroundColor: Colors.primary, borderColor: Colors.primary },
});
