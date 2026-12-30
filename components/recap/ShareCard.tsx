import { useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Txt } from '@/components/ui/Txt';
import { plural } from '@/lib/format';
import { shareItems, shareText, shareTitle, type MyRecap } from '@/lib/recap';
import { CAN_DRAW, shareImage } from '@/lib/recapImage';
import { Colors, Radius, Space } from '@/theme';

const FAILED = "That didn't work. Try again.";

/** Shares only what's picked. Nothing that says where I go is picked to start with. */
export function ShareCard({ recap }: { recap: MyRecap }) {
  const items = shareItems(recap);
  const [picked, setPicked] = useState(() => new Set(items.filter((i) => !i.names).map((i) => i.id)));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const chosen = items.filter((i) => picked.has(i.id));
  const left = recap.visits - (recap.open?.visits ?? recap.visits);

  if (!items.length) {
    return (
      <View style={styles.card}>
        <Txt variant="display">That's your {recap.year}</Txt>
        <Txt tone="soft">All of your visits this year are private, so there's nothing here to share.</Txt>
      </View>
    );
  }

  const flip = (id: string) => {
    setMessage(null);
    setPicked((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };
  const text = async () => {
    const words = shareText(recap.year, chosen);
    // Most desktop browsers can't open a share sheet.
    if (Platform.OS === 'web' && !navigator.share) {
      try {
        await navigator.clipboard.writeText(words);
        setMessage('Copied. Paste it anywhere.');
      } catch {
        setMessage(FAILED);
      }
      return;
    }
    // Closing the share sheet without picking anything isn't a problem.
    await Share.share({ message: words }).catch(() => {});
  };
  const image = async () => {
    setBusy(true);
    setMessage(null);
    try {
      if ((await shareImage(shareTitle(recap.year), chosen.map((i) => i.line))) === 'saved') setMessage('Saved to your downloads.');
    } catch {
      setMessage(FAILED);
    } finally {
      setBusy(false);
    }
  };
  const chips = (names: boolean) => (
    <View style={styles.chips}>
      {items
        .filter((i) => i.names === names)
        .map((i) => (
          <Chip key={i.id} label={i.label} icon={picked.has(i.id) ? 'checkmark' : 'add'} selected={picked.has(i.id)} onPress={() => flip(i.id)} />
        ))}
    </View>
  );

  return (
    <View style={styles.card}>
      <Txt variant="display">Share your {recap.year}</Txt>
      <View style={styles.preview} accessibilityLiveRegion="polite">
        <Txt variant="heading" tone="onPrimary">
          {shareTitle(recap.year)}
        </Txt>
        {chosen.map((i) => (
          <Txt key={i.id} tone="onPrimarySoft">
            {i.line}
          </Txt>
        ))}
      </View>
      {chips(false)}
      {items.some((i) => i.names) ? (
        <View style={styles.names}>
          <Txt variant="meta" tone="soft">
            These say where you go, so they start off.
          </Txt>
          {chips(true)}
        </View>
      ) : null}
      {left > 0 ? (
        <Txt variant="meta" tone="soft">
          {plural(left, 'private visit')} left out of everything here.
        </Txt>
      ) : null}
      <View style={styles.actions}>
        <Button icon="share-outline" label="Share" disabled={!chosen.length} onPress={text} />
        {CAN_DRAW ? <Button kind="outline" icon="image-outline" label="Share as a picture" busy={busy} disabled={!chosen.length} onPress={image} /> : null}
        <Txt variant="meta" tone="soft" style={styles.message} accessibilityLiveRegion="polite">
          {message ?? ''}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Space.lg },
  preview: { gap: 6, padding: Space.lg, borderRadius: Radius.lg, backgroundColor: Colors.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  names: { gap: Space.sm },
  actions: { gap: Space.sm },
  message: { textAlign: 'center', minHeight: 19 },
});
