import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PersonRow } from '@/components/people/PersonRow';
import { IconButton } from '@/components/ui/Button';
import { Confirm } from '@/components/ui/Confirm';
import { Txt } from '@/components/ui/Txt';
import type { User } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Space } from '@/theme';

/** Someone who follows me, with a way to stop them. */
export function FollowerRow({ user }: { user: User }) {
  const { me, removeFollower } = useAppStore();
  const [step, setStep] = useState<'asking' | 'removed' | null>(null);
  if (step === 'removed') {
    return (
      <View style={styles.note}>
        <Txt variant="meta" tone="soft" accessibilityLiveRegion="polite">
          {user.name} no longer follows you.
        </Txt>
      </View>
    );
  }
  return (
    <View>
      <View style={styles.row}>
        <View style={styles.flex}>
          <PersonRow user={user} />
        </View>
        <IconButton icon="person-remove-outline" label={`Remove ${user.name}`} color={Colors.inkSoft} onPress={() => setStep('asking')} />
      </View>
      {step === 'asking' ? (
        <View style={styles.confirm}>
          <Confirm
            text={
              me.private
                ? `Remove ${user.name} as a follower? They'll have to ask before they can follow you again. They aren't told.`
                : `Remove ${user.name} as a follower? Your profile is public, so they can follow you again and still see your visits. To stop that, block them or make your profile private.`
            }
            yes="Remove follower"
            no="Keep them"
            onYes={() => {
              setStep('removed');
              void removeFollower(user.id).then((ok) => ok || setStep(null));
            }}
            onNo={() => setStep(null)}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: Space.sm },
  confirm: { paddingHorizontal: Space.lg, paddingBottom: Space.lg },
  note: { minHeight: 60, justifyContent: 'center', paddingHorizontal: Space.lg },
});
