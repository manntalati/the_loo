import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { WeekTable } from '@/components/hours/HoursCard';
import { HoursEditor } from '@/components/hours/HoursEditor';
import { Button } from '@/components/ui/Button';
import { ConfirmRow } from '@/components/ui/Confirm';
import { Divider, EmptyState, Screen, Section } from '@/components/ui/Layout';
import { Nothing } from '@/components/ui/Loading';
import { Txt } from '@/components/ui/Txt';
import { draftFrom, hoursOfDraft, type HoursDraft } from '@/lib/hours';
import type { Bathroom } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useHours, usePlaceHours } from '@/store/hours';
import { useBathrooms } from '@/store/views';
import { Space } from '@/theme';

export default function HoursScreen() {
  const { bathroomId } = useLocalSearchParams<{ bathroomId: string }>();
  const view = useBathrooms([bathroomId]);
  const place = useAppStore().bathroom(bathroomId);
  if (!place) {
    return (
      <Screen>
        <Nothing view={view} empty={<EmptyState title="Bathroom not found" body="It may have been removed. Go back and pick another one." />} />
      </Screen>
    );
  }
  return <Hours place={place} />;
}

function Hours({ place }: { place: Bathroom }) {
  const router = useRouter();
  const { isModerator } = useAppStore();
  const { saveHours, removeHours } = useHours();
  const { known } = usePlaceHours(place);
  // What's known can arrive after this opens. It fills the form until someone changes it.
  const [changed, setChanged] = useState<HoursDraft | null>(null);
  const draft = changed ?? draftFrom(known?.week ?? null);
  const hours = hoursOfDraft(draft);
  const removable = known?.source === 'people' && (known.mine || isModerator);

  return (
    <Screen
      footer={
        <Button
          label="Save hours"
          disabled={!hours}
          onPress={() => {
            if (hours) void saveHours(place.id, hours);
            router.back();
          }}
        />
      }
    >
      <View style={{ gap: Space.xs }}>
        <Txt variant="title">{place.venue}</Txt>
        <Txt tone="soft">{place.name}</Txt>
      </View>
      {known?.week && !draft.fits ? (
        <Section title="Now showing" hint="This place closes in between. Saving here replaces that with one opening a day.">
          <WeekTable week={known.week} />
        </Section>
      ) : null}
      <HoursEditor draft={draft} onChange={setChanged} />
      {hours ? (
        <Txt tone="soft">Set when people can get in. The latest answer is the one everyone sees.</Txt>
      ) : (
        <View style={{ gap: Space.md }}>
          <Txt accessibilityLiveRegion="polite">If it never opens, report it instead and we'll take it down.</Txt>
          <Button
            kind="outline"
            label="Report it as closed"
            onPress={() => router.replace({ pathname: '/report', params: { type: 'bathroom', id: place.id } })}
          />
        </View>
      )}
      {removable ? (
        <View>
          <Divider />
          <ConfirmRow
            title="Remove these hours"
            detail={known.mine ? 'You set them' : 'You can as a moderator'}
            text="Whatever was there before shows again."
            yes="Remove hours"
            no="Keep them"
            onYes={() => {
              void removeHours(place.id);
              router.back();
            }}
          />
        </View>
      ) : null}
    </Screen>
  );
}
