import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Screen, Section } from '@/components/ui/Layout';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Txt } from '@/components/ui/Txt';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

const OFFER_IDEAS = ['$1 off any drink', '10% off snacks', 'Free coffee refill'];
const LENGTHS = [7, 14, 30];

export default function PromoteScreen() {
  const router = useRouter();
  const { bathroomId } = useLocalSearchParams<{ bathroomId: string }>();
  const { bathroom, statsFor, promotionFor, startPromotion, hasServer } = useAppStore();
  const current = promotionFor(bathroomId);
  const [headline, setHeadline] = useState(current?.headline ?? '');
  const [offer, setOffer] = useState(current?.offer ?? '');
  const [days, setDays] = useState(14);
  const place = bathroom(bathroomId);
  const ready = place && headline.trim() && offer.trim();

  const start = () => {
    startPromotion({
      bathroomId,
      headline: headline.trim(),
      offer: offer.trim(),
      endsAt: new Date(Date.now() + days * 86_400_000).toISOString(),
    });
    router.back();
  };

  return (
    <Screen
      footer={
        <>
          <Button label="Start promotion" onPress={start} disabled={!ready} />
          <Txt variant="meta" tone="faint" style={styles.centered}>
            {hasServer ? 'Goes live right away. Nothing is charged during the preview.' : 'Demo: only shows on this phone.'}
          </Txt>
        </>
      }
    >
      <Field
        label="Why stop here"
        value={headline}
        onChangeText={setHeadline}
        placeholder="Cleaned every hour, on the hour"
        maxLength={50}
      />
      <View style={{ gap: Space.sm }}>
        <Field label="Offer for people who stop in" value={offer} onChangeText={setOffer} placeholder="Free coffee refill" maxLength={40} hint="They show it at your counter." />
        <View style={styles.chips}>
          {OFFER_IDEAS.map((idea) => (
            <Chip key={idea} label={idea} selected={offer === idea} onPress={() => setOffer(idea)} />
          ))}
        </View>
      </View>
      <Section title="Run it for">
        <View style={styles.chips}>
          {LENGTHS.map((n) => (
            <Chip key={n} label={`${n} days`} selected={days === n} onPress={() => setDays(n)} />
          ))}
        </View>
      </Section>
      <Section title="Preview">
        <View style={styles.preview}>
          <View style={styles.flex}>
            <Txt variant="metaStrong" tone="onPromo">
              Promoted
            </Txt>
            <Txt variant="strong">{place?.venue}</Txt>
            <Txt variant="meta" tone="soft">
              {headline.trim() || 'Why stop here'}
            </Txt>
            <Txt variant="metaStrong" tone="onPromo">
              {offer.trim() || 'Your offer'}
            </Txt>
          </View>
          <ScoreTile score={statsFor(bathroomId).avgScore} />
        </View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centered: { textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.promo,
    backgroundColor: Colors.promoWash,
  },
});
