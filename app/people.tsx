import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { PersonRow } from '@/components/people/PersonRow';
import { Field } from '@/components/ui/Field';
import { LinkRow, Screen, Section } from '@/components/ui/Layout';
import { Nothing } from '@/components/ui/Loading';
import { Txt } from '@/components/ui/Txt';
import { plural } from '@/lib/format';
import type { PersonFacts } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useFindPeople } from '@/store/views';
import { Space } from '@/theme';

const detail = ({ ranked = 0, mutual = 0 }: Partial<PersonFacts>) =>
  mutual ? `${plural(ranked, 'bathroom')} · followed by ${plural(mutual, 'friend')}` : plural(ranked, 'bathroom');

export default function PeopleScreen() {
  const { me } = useAppStore();
  const [query, setQuery] = useState('');
  const found = useFindPeople(query);
  const typed = query.trim();

  return (
    <Screen>
      <Field label="Search" value={query} onChangeText={setQuery} placeholder="Name, username or city" autoCapitalize="none" autoCorrect={false} />
      <Section title={typed ? 'Results' : 'People you might like'}>
        <View style={styles.bleed}>
          {found.people.map(({ user, facts }) => (
            <PersonRow key={user.id} user={user} detail={detail(facts)} />
          ))}
        </View>
        {found.people.length === 0 ? (
          <Nothing
            view={found}
            empty={<Txt tone="soft">{typed ? `Nobody called "${typed}" here yet.` : 'You already follow everyone here.'}</Txt>}
          />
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
