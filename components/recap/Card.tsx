import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import type { Look } from '@/components/recap/look';
import { Lay, Rise } from '@/components/recap/motion';
import { Eyes } from '@/components/ui/Eyes';
import { Txt } from '@/components/ui/Txt';
import { PLACE_TYPES } from '@/constants/places';
import { formatScore } from '@/lib/format';
import { MONTHS, TAPS, busiestMonth, cardText, type CardId, type Recap } from '@/lib/recap';
import { Font, Space } from '@/theme';

const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', 'aria-hidden': true } as const;

/** One card of the story, apart from the one for sharing. */
export function Card({ id, recap, look }: { id: CardId; recap: Recap; look: Look }) {
  const { width } = useWindowDimensions();
  const { label, title, detail } = cardText(id, recap);
  // Long names step down so they still fit a small phone.
  const size = (title.length <= 14 ? 60 : title.length <= 26 ? 46 : 36) * (width < 360 ? 0.84 : 1);
  return (
    <View style={styles.card}>
      <Picture id={id} recap={recap} look={look} />
      <View style={styles.words}>
        <Rise order={1}>
          <Txt variant="strong" style={[styles.label, { color: look.soft }]}>
            {label}
          </Txt>
        </Rise>
        <Rise order={2}>
          <Txt
            variant="display"
            maxFontSizeMultiplier={1.4}
            style={{ color: look.ink, fontSize: size, lineHeight: size * 1.04, letterSpacing: -size * 0.03 }}
          >
            {title}
          </Txt>
        </Rise>
        {id === 'cities' ? <Cities recap={recap} look={look} /> : null}
        {id === 'taps' ? <Taps recap={recap} look={look} /> : null}
        {detail ? (
          <Rise order={3}>
            <Txt style={[styles.detail, { color: look.soft }]}>{detail}</Txt>
          </Rise>
        ) : null}
        {(id === 'best' && recap.best?.onlyMe) || (id === 'worst' && recap.worst?.onlyMe) || (id === 'first' && recap.first?.onlyMe) || (id === 'only' && recap.best?.onlyMe) ? (
          <Rise order={4} style={styles.private}>
            <Ionicons name="lock-closed-outline" size={16} color={look.soft} />
            <Txt variant="meta" style={{ color: look.soft }}>
              A private visit
            </Txt>
          </Rise>
        ) : null}
      </View>
    </View>
  );
}

function Picture({ id, recap, look }: { id: CardId; recap: Recap; look: Look }): ReactNode {
  switch (id) {
    case 'intro':
      return (
        <Rise style={styles.picture}>
          <View {...hidden}>
            <Eyes size={92} color={look.tile} />
          </View>
        </Rise>
      );
    case 'visits':
      return <Wall count={recap.visits} look={look} />;
    case 'regular':
      return <Wall count={recap.regular!.visits} look={look} />;
    case 'streak':
      return <Wall count={recap.streak} look={look} icon />;
    case 'months':
      return <Months recap={recap} look={look} />;
    case 'kind':
      return (
        <Lay style={[styles.big, styles.picture, { backgroundColor: look.tile }]}>
          <View {...hidden}>
            <Ionicons name={PLACE_TYPES[recap.kind!.type].icon} size={64} color={look.onTile} />
          </View>
        </Lay>
      );
    case 'change':
      return (
        <View {...hidden} style={[styles.picture, styles.change]}>
          <Score value={recap.change!.from} look={look} small />
          <Ionicons name="arrow-forward" size={30} color={look.soft} />
          <Score value={recap.change!.to} look={look} order={8} />
        </View>
      );
    case 'taste':
      return <Scale diff={recap.taste!.diff} look={look} />;
    case 'first':
      return <Score value={recap.first!.score} look={look} />;
    case 'worst':
      return <Score value={recap.worst!.score} look={look} />;
    case 'best':
    case 'only':
      return <Score value={recap.best!.score} look={look} />;
    default:
      return null;
  }
}

function Score({ value, look, small, order }: { value: number; look: Look; small?: boolean; order?: number }) {
  return (
    <Lay
      order={order}
      style={[styles.big, !small && styles.picture, small ? { width: 88, height: 88, borderRadius: 16, backgroundColor: look.empty } : { backgroundColor: look.tile }]}
    >
      <View accessible accessibilityRole="image" accessibilityLabel={`You gave it ${formatScore(value)} out of 10`}>
        <Txt allowFontScaling={false} style={[styles.score, small && styles.scoreSmall, { color: small ? look.ink : look.onTile }]}>
          {formatScore(value)}
        </Txt>
      </View>
    </Lay>
  );
}

/** Where I sit between tough and kind. Three points either way is as far as it goes. */
function Scale({ diff, look }: { diff: number; look: Look }) {
  const at = (Math.max(-3, Math.min(3, diff)) + 3) / 6;
  return (
    <View {...hidden} style={[styles.scale, styles.picture]}>
      <View style={styles.track}>
        <View style={[styles.rail, { backgroundColor: look.empty }]} />
        <View style={[styles.middle, { backgroundColor: look.soft }]} />
        <View style={styles.travel}>
          <Lay order={4} style={[styles.marker, { left: `${at * 100}%`, backgroundColor: look.tile }]} />
        </View>
      </View>
      <View style={styles.ends}>
        {['Tough', 'Everyone else', 'Kind'].map((word) => (
          <Txt key={word} variant="meta" style={{ color: look.soft }}>
            {word}
          </Txt>
        ))}
      </View>
    </View>
  );
}

/** A tile for each one, up to a wall of 120. */
function Wall({ count, look, icon }: { count: number; look: Look; icon?: boolean }) {
  const shown = Math.min(count, 120);
  const size = shown <= 12 ? 48 : shown <= 40 ? 34 : shown <= 80 ? 24 : 18;
  return (
    <View {...hidden} style={[styles.wall, styles.picture, { gap: size > 30 ? 6 : 4 }]}>
      {Array.from({ length: shown }, (_, i) => (
        <Lay key={i} order={Math.min(i, 30)} style={[styles.tile, { width: size, height: size, borderRadius: size * 0.2, backgroundColor: look.tile }]}>
          {icon ? <Ionicons name="checkmark" size={size * 0.55} color={look.onTile} /> : null}
        </Lay>
      ))}
    </View>
  );
}

function Months({ recap: { months }, look }: { recap: Recap; look: Look }) {
  const most = Math.max(...months);
  const busiest = busiestMonth(months);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Visits by month: ${months.flatMap((n, i) => (n ? [`${MONTHS[i]} ${n}`] : [])).join(', ')}`}
      style={[styles.months, styles.picture]}
    >
      {months.map((n, i) => (
        <View key={i} {...hidden} style={styles.month}>
          <Txt allowFontScaling={false} variant="metaStrong" style={{ color: i === busiest ? look.ink : 'transparent' }}>
            {n}
          </Txt>
          <Lay
            order={i * 2}
            style={{ alignSelf: 'stretch', height: n ? Math.max(10, (n / most) * 150) : 4, borderRadius: 5, backgroundColor: i === busiest ? look.tile : look.empty }}
          />
          <Txt allowFontScaling={false} variant="meta" style={{ color: i === busiest ? look.ink : look.soft }}>
            {MONTHS[i][0]}
          </Txt>
        </View>
      ))}
    </View>
  );
}

function Cities({ recap: { cities }, look }: { recap: Recap; look: Look }) {
  return (
    <View style={styles.list}>
      {cities.map((c, i) => (
        <Rise key={c.name} order={3 + i} style={[styles.city, { borderTopColor: look.empty }]}>
          <Txt variant="title" style={[styles.flex, { color: look.ink }]}>
            {c.name}
          </Txt>
          <Txt variant="strong" style={{ color: look.soft }} accessibilityLabel={`${c.visits} visits`}>
            {c.visits}
          </Txt>
        </Rise>
      ))}
    </View>
  );
}

function Taps({ recap: { taps }, look }: { recap: Recap; look: Look }) {
  return (
    <View style={styles.list}>
      {TAPS.flatMap(({ id, label }, i) => {
        const value = taps[id];
        if (value == null) return [];
        return [
          <Rise key={id} order={3 + i}>
            <View accessible accessibilityLabel={`${label}, ${value.toFixed(1)} out of 5`} style={styles.tap}>
              <View style={styles.tapWords}>
                <Txt variant="heading" accessibilityRole="none" style={[styles.flex, { color: look.ink }]}>
                  {label}
                </Txt>
                <Txt variant="heading" accessibilityRole="none" style={{ color: look.ink }}>
                  {value.toFixed(1)}
                </Txt>
              </View>
              <View style={styles.meter}>
                {[0, 1, 2, 3, 4].map((n) => (
                  <View key={n} style={[styles.meterTile, { backgroundColor: look.empty }]}>
                    <View style={{ height: '100%', width: `${Math.max(0, Math.min(1, value - n)) * 100}%`, backgroundColor: look.tile }} />
                  </View>
                ))}
              </View>
            </View>
          </Rise>,
        ];
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: Space.xl },
  words: { gap: Space.md },
  label: { fontSize: 20, lineHeight: 26 },
  detail: { fontFamily: Font.medium, fontSize: 20, lineHeight: 27 },
  private: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  picture: { marginBottom: Space.sm },
  big: { width: 124, height: 124, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  score: { fontFamily: Font.bold, fontSize: 52, lineHeight: 58, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  scoreSmall: { fontSize: 34, lineHeight: 40 },
  change: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  wall: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { alignItems: 'center', justifyContent: 'center' },
  scale: { gap: Space.sm },
  track: { height: 48, justifyContent: 'center' },
  rail: { height: 10, borderRadius: 5 },
  middle: { position: 'absolute', left: '50%', width: 2, height: 24, marginLeft: -1 },
  travel: { position: 'absolute', left: 0, right: 48, top: 0, bottom: 0 },
  marker: { position: 'absolute', width: 48, height: 48, borderRadius: 10 },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
  months: { flexDirection: 'row', alignItems: 'flex-end', gap: 5 },
  month: { flex: 1, alignItems: 'center', gap: 5 },
  list: { gap: Space.md, marginVertical: Space.sm },
  city: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingTop: Space.md, borderTopWidth: 1 },
  tap: { gap: 6 },
  tapWords: { flexDirection: 'row' },
  meter: { flexDirection: 'row', gap: 4 },
  meterTile: { flex: 1, height: 14, borderRadius: 4, overflow: 'hidden' },
});
