import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { ReportButton } from '@/components/people/ReportButton';
import { Avatar } from '@/components/ui/Avatar';
import { IconButton } from '@/components/ui/Button';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Txt } from '@/components/ui/Txt';
import { conditionById } from '@/constants/tags';
import { joinNames, ordinal } from '@/lib/format';
import { dayAgo } from '@/lib/privacy';
import type { Rating } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

/** One person's visit: who, where, what they gave it that day, and what they said. */
export function ActivityCard({ rating, onBathroomPage }: { rating: Rating; onBathroomPage?: boolean }) {
  const router = useRouter();
  const { meId, user, bathroom, reactionsTo, wantToGo, toggleLike, toggleWantToGo } = useAppStore();
  const person = user(rating.userId);
  const place = bathroom(rating.bathroomId);
  if (!person || !place) return null;

  const mine = person.id === meId;
  const { likes, liked, comments } = reactionsTo(rating.id);
  const saved = wantToGo.includes(place.id);
  const companions = (rating.withUserIds ?? []).flatMap((id) => user(id)?.name.split(' ')[0] ?? []);
  const conditions = rating.conditions.flatMap((id) => conditionById.get(id) ?? []);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${person.name}'s profile`}
          hitSlop={4}
          onPress={() => router.push(`/user/${person.id}`)}
        >
          <Avatar user={person} size={42} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.flex, pressed && { opacity: 0.65 }]}
          onPress={() => router.push(onBathroomPage ? `/activity/${rating.id}` : `/bathroom/${place.id}`)}
        >
          {onBathroomPage ? (
            <Txt variant="strong">{mine ? 'You' : person.name}</Txt>
          ) : (
            <Txt>
              <Txt variant="strong">{mine ? 'You' : person.name}</Txt> {rating.nth > 1 ? 'went back to' : 'went to'} <Txt variant="strong">{place.venue}</Txt>
            </Txt>
          )}
          <Txt variant="meta" tone="faint">
            {[
              ...(onBathroomPage ? [] : [place.city]),
              ...(rating.nth > 1 ? [`${ordinal(rating.nth)} visit`] : []),
              ...(companions.length ? [`with ${joinNames(companions)}`] : []),
              dayAgo(rating.createdAt),
            ].join(' · ')}
            {rating.onlyMe ? (
              <>
                {' · '}
                <Ionicons name="lock-closed" size={12} color={Colors.inkSoft} accessibilityLabel="Only me" /> Only me
              </>
            ) : null}
          </Txt>
        </Pressable>
        <ScoreTile score={rating.score} size={42} />
      </View>

      <View style={styles.indent}>
        {rating.caption ? <Txt>{rating.caption}</Txt> : null}
        {rating.photoUri ? (
          <Image source={{ uri: rating.photoUri }} style={styles.photo} accessibilityLabel={`Photo of ${place.venue}`} />
        ) : null}
        {conditions.length ? (
          <View style={styles.conditions}>
            {conditions.map((c) => (
              <View key={c.id} style={styles.condition}>
                <Ionicons name={c.icon} size={14} color={c.polarity === 'bad' ? Colors.danger : Colors.primaryText} />
                <Txt variant="meta" tone="soft">
                  {c.label}
                </Txt>
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.actions}>
          <IconButton
            icon={liked ? 'heart' : 'heart-outline'}
            label={liked ? 'Unlike' : 'Like'}
            count={likes}
            selected={liked}
            color={liked ? Colors.primaryText : Colors.inkSoft}
            onPress={() => toggleLike(rating.id)}
          />
          <IconButton
            icon="chatbubble-outline"
            label="Comments"
            count={comments}
            color={Colors.inkSoft}
            onPress={() => router.push(`/activity/${rating.id}`)}
          />
          {mine || onBathroomPage ? null : (
            <IconButton
              icon={saved ? 'bookmark' : 'bookmark-outline'}
              label={saved ? 'Remove from want to go' : 'Save to want to go'}
              selected={saved}
              color={saved ? Colors.primaryText : Colors.inkSoft}
              onPress={() => toggleWantToGo(place.id)}
            />
          )}
          <ReportButton type="rating" id={rating.id} by={person.id} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { paddingHorizontal: Space.lg, paddingTop: Space.lg, paddingBottom: Space.xs, gap: Space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  indent: { marginLeft: 42 + Space.md, gap: Space.sm },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: Radius.md, backgroundColor: Colors.sunken },
  conditions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.md, rowGap: Space.xs },
  condition: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actions: { flexDirection: 'row', gap: Space.sm, marginLeft: -11 },
});
