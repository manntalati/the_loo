import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState, Screen } from '@/components/ui/Layout';
import { MoreBelow, Nothing } from '@/components/ui/Loading';
import { Txt } from '@/components/ui/Txt';
import { useAppStore } from '@/store/AppStore';
import { useRequests } from '@/store/privacy';
import { Space } from '@/theme';

/** People who want to follow me. */
export default function RequestsScreen() {
  const router = useRouter();
  const { me, approveFollower, declineFollower } = useAppStore();
  const requests = useRequests();
  // Stay in place once answered, so the next one doesn't jump under your thumb.
  const [answers, setAnswers] = useState<Record<string, 'approved' | 'declined' | undefined>>({});
  const [first] = useState(requests.people);
  const people = [...requests.people, ...first.filter((p) => answers[p.id] && !requests.people.some((x) => x.id === p.id))];

  const answer = async (id: string, how: 'approved' | 'declined') => {
    setAnswers((a) => ({ ...a, [id]: how }));
    if (!(await (how === 'approved' ? approveFollower(id) : declineFollower(id)))) setAnswers((a) => ({ ...a, [id]: undefined }));
  };

  return (
    <Screen>
      {people.length === 0 ? (
        <Nothing
          view={requests}
          empty={
            <EmptyState
              title="No requests"
              body={me.private ? 'People who ask to follow you show up here.' : 'Your profile is public, so people can follow you without asking.'}
              action={me.private ? undefined : { label: 'Privacy settings', onPress: () => router.push('/privacy') }}
            />
          }
        />
      ) : (
        <>
          <Txt tone="soft">People you approve can see every visit you haven't set to "Only me". Nobody is told if you decline.</Txt>
          {people.map((person) => (
            <View key={person.id} style={styles.request}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${person.name}'s profile`}
                onPress={() => router.push(`/user/${person.id}`)}
                style={({ pressed }) => [styles.person, pressed && { opacity: 0.65 }]}
              >
                <Avatar user={person} size={44} />
                <View style={styles.flex}>
                  <Txt variant="strong">{person.name}</Txt>
                  <Txt variant="meta" tone="soft">
                    @{person.handle}
                  </Txt>
                </View>
              </Pressable>
              {answers[person.id] ? (
                <Txt variant="meta" tone="soft" accessibilityLiveRegion="polite">
                  {answers[person.id] === 'approved' ? 'Follows you now' : 'Declined'}
                </Txt>
              ) : (
                <View style={styles.buttons}>
                  <Button small label="Approve" onPress={() => answer(person.id, 'approved')} />
                  <Button small kind="outline" label="Decline" onPress={() => answer(person.id, 'declined')} />
                </View>
              )}
            </View>
          ))}
          <MoreBelow view={requests} button />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  request: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 48 },
  buttons: { flexDirection: 'row', gap: Space.sm },
});
