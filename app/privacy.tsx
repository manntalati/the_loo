import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SwitchRow } from '@/components/privacy/SwitchRow';
import { Choice } from '@/components/ui/Choice';
import { Confirm } from '@/components/ui/Confirm';
import { Divider, LinkRow, Screen, Section } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { plural } from '@/lib/format';
import { useAppStore } from '@/store/AppStore';
import { Space } from '@/theme';

/** Who sees where I go. */
export default function PrivacyScreen() {
  const router = useRouter();
  const { me, meId, privacy, factsFor, setPrivate, setNewVisitsOnlyMe } = useAppStore();
  const [asking, setAsking] = useState(false);
  const { waiting } = privacy;
  const { followers = 0 } = factsFor(meId);

  const flip = (on: boolean) => {
    if (!on && waiting.length) setAsking(true);
    else void setPrivate(on);
  };

  return (
    <Screen>
      <View>
        <SwitchRow
          icon="lock-closed-outline"
          title="Private profile"
          detail={me.private ? 'Only followers you approve see your visits, list and guides.' : 'Anyone with an account can see your visits, list and guides.'}
          value={!!me.private}
          onChange={flip}
        />
        {asking ? (
          <View style={styles.confirm}>
            <Confirm
              text={`${plural(waiting.length, 'person is', 'people are')} waiting to follow you. If you go public, their requests are dropped and they can follow you without asking.`}
              yes="Make it public"
              no="Stay private"
              onYes={() => {
                setAsking(false);
                void setPrivate(false);
              }}
              onNo={() => setAsking(false)}
            />
          </View>
        ) : null}
        {me.private ? (
          <>
            <Divider />
            <LinkRow
              icon="person-add-outline"
              title="Follow requests"
              detail={waiting.length ? `${waiting.length} waiting` : 'None waiting'}
              onPress={() => router.push('/requests')}
            />
            <Divider />
            <LinkRow
              icon="people-outline"
              title="Your followers"
              detail={followers ? `${followers} already ${followers === 1 ? 'sees' : 'see'} everything. Remove anyone who shouldn't.` : 'Nobody yet'}
              onPress={() => router.push({ pathname: '/connections/[id]', params: { id: meId, tab: 'followers' } })}
            />
          </>
        ) : null}
      </View>

      <Section title="New visits are visible to" hint="You can change this for each visit, before or after you save it.">
        <View accessibilityRole="radiogroup" accessibilityLabel="New visits are visible to" style={styles.choices}>
          <Choice
            label={me.private ? 'Followers you approved' : 'Friends, followers and anyone with an account'}
            selected={!privacy.onlyMe}
            onPress={() => void setNewVisitsOnlyMe(false)}
          />
          <Choice label="Only me" selected={privacy.onlyMe} onPress={() => void setNewVisitsOnlyMe(true)} />
        </View>
      </Section>

      <Section title="What other people never see">
        <Txt tone="soft">The time of a visit. We only keep the day, so nobody can tell when you were somewhere.</Txt>
        <Txt tone="soft">
          Anything about an "Only me" visit. It isn't in the place's score, your count, or anyone's list.
        </Txt>
        <Txt tone="soft">
          Who you are, if your profile is private and they don't follow you. They get your name, username and photo. Your scores still
          count toward a place's average, without your name.
        </Txt>
        <Txt tone="soft">Anyone without an account never sees who went where.</Txt>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  confirm: { paddingVertical: Space.md },
  choices: { gap: Space.sm },
});
