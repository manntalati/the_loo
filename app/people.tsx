import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { PersonRow } from '@/components/people/PersonRow';
import { Field } from '@/components/ui/Field';
import { LinkRow, Screen, Section } from '@/components/ui/Layout';
import { useReloadOnFocus } from '@/components/ui/refresh';
import { Txt } from '@/components/ui/Txt';
import { plural } from '@/lib/format';
import { flatten } from '@/lib/ranking';
import { useAppStore } from '@/store/AppStore';
import { Space } from '@/theme';

export default function PeopleScreen() {
  const { meId, users, me, followingOf, rankingOf } = useAppStore();
  const [query, setQuery] = useState('');
  // Fixed at open, so following someone does not make their row jump away.
  const [followedAtOpen] = useState(() => new Set(followingOf(meId)));
  const suggested = users.filter((u) => u.id !== meId && !followedAtOpen.has(u.id));

  useReloadOnFocus();

  const q = query.trim().toLowerCase().replace(/^@/, '');
  const shown = q
    ? users.filter((u) => u.id !== meId && `${u.name} ${u.handle} ${u.city}`.toLowerCase().includes(q))
    : suggested;

  const detail = (id: string) => {
    const mutual = followingOf(meId).filter((friend) => followingOf(friend).includes(id)).length;
    const count = plural(flatten(rankingOf(id)).length, 'bathroom');
    return mutual ? `${count} · followed by ${plural(mutual, 'friend')}` : count;
  };

  return (
    <Screen>
      <Field label="Search" value={query} onChangeText={setQuery} placeholder="Name, username or city" autoCapitalize="none" autoCorrect={false} />
      <Section title={q ? 'Results' : 'People you might like'}>
        <View style={styles.bleed}>
          {shown.map((u) => (
            <PersonRow key={u.id} user={u} detail={detail(u.id)} />
          ))}
        </View>
        {shown.length === 0 ? (
          <Txt tone="soft">{q ? `Nobody called "${query.trim()}" here yet.` : 'You already follow everyone here.'}</Txt>
        ) : null}
      </Section>
      <LinkRow
        icon="paper-plane-outline"
        title="Invite a friend"
        detail="Send them your username"
        onPress={() => {
          Share.share({ message: `I rank bathrooms on The Loo. Find me: @${me.handle}` }).catch(() => {});
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ bleed: { marginHorizontal: -Space.lg } });
