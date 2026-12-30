import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { ActivityCard } from '@/components/people/ActivityCard';
import { TapSummary } from '@/components/rank/TapRow';
import { ReportButton } from '@/components/people/ReportButton';
import { OnlyMeSwitch } from '@/components/privacy/OnlyMeSwitch';
import { PlaceRow } from '@/components/place/PlaceRow';
import { Avatar } from '@/components/ui/Avatar';
import { ConfirmRow } from '@/components/ui/Confirm';
import { Button } from '@/components/ui/Button';
import { Divider, EmptyState, LinkRow, Screen } from '@/components/ui/Layout';
import { Nothing } from '@/components/ui/Loading';
import { Txt } from '@/components/ui/Txt';
import { timeAgo } from '@/lib/format';
import { useAppStore } from '@/store/AppStore';
import { useVisit } from '@/store/views';
import { Colors, Font, Radius, Space } from '@/theme';

/** One visit with its comments. */
export default function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { meId, user, bathroom, myPlace, addComment, deleteVisit, setVisitOnlyMe } = useAppStore();
  const { rating, comments: thread, ...view } = useVisit(id);
  const [text, setText] = useState('');

  const place = rating && bathroom(rating.bathroomId);
  if (!rating || !place) {
    return (
      <Screen>
        <Nothing view={view} empty={<EmptyState title="This visit is gone" body="It may have been deleted." />} />
      </Screen>
    );
  }

  const send = () => {
    addComment(rating.id, text.trim());
    setText('');
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Visit' }} />
      <Screen
        footer={
          <View style={styles.compose}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Add a comment"
              placeholderTextColor={Colors.inkFaint}
              accessibilityLabel="Add a comment"
              multiline
              style={styles.input}
            />
            <Button label="Send" onPress={send} disabled={!text.trim()} />
          </View>
        }
      >
        <View style={styles.bleed}>
          <PlaceRow bathroom={place} />
          <Divider />
          <ActivityCard rating={rating} onBathroomPage />
          <Divider />
        </View>
        {rating.taps ? <TapSummary taps={rating.taps} /> : null}
        {thread.length === 0 ? (
          <Nothing view={view} empty={<Txt tone="soft">No comments yet.</Txt>} />
        ) : (
          thread.map((comment) => {
            const author = user(comment.userId);
            return author ? (
              <View key={comment.id} style={styles.comment}>
                <Avatar user={author} size={32} />
                <View style={styles.flex}>
                  <Txt variant="meta" tone="faint">
                    <Txt variant="metaStrong">{author.id === meId ? 'You' : author.name}</Txt> {timeAgo(comment.createdAt)}
                  </Txt>
                  <Txt>{comment.text}</Txt>
                </View>
                <ReportButton type="comment" id={comment.id} by={author.id} />
              </View>
            ) : null;
          })
        )}
        {rating.userId === meId ? (
          <View>
            <Divider />
            <OnlyMeSwitch value={!!rating.onlyMe} onChange={(on) => void setVisitOnlyMe(rating.id, on)} />
            <Divider />
            <LinkRow
              icon="add-circle-outline"
              title="Log another visit"
              onPress={() => router.push({ pathname: '/rank', params: { bathroomId: place.id } })}
            />
            <Divider />
            <ConfirmRow
              title="Delete this visit"
              text={
                (myPlace(place.id)?.visits ?? 1) > 1
                  ? 'This also deletes its note, photo and comments. Your score comes from the visits that are left.'
                  : `This also deletes its note, photo and comments. It's your only visit, so ${place.venue} comes off your list.`
              }
              yes="Delete visit"
              no="Keep it"
              onYes={() => {
                router.back();
                void deleteVisit(rating);
              }}
            />
          </View>
        ) : null}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bleed: { marginHorizontal: -Space.lg, marginTop: -Space.lg },
  comment: { flexDirection: 'row', gap: Space.md },
  compose: { flexDirection: 'row', alignItems: 'flex-end', gap: Space.sm },
  input: {
    flex: 1,
    minHeight: 50,
    maxHeight: 120,
    paddingHorizontal: Space.md,
    paddingVertical: 14,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
    fontFamily: Font.regular,
    fontSize: 16,
    color: Colors.ink,
  },
});
