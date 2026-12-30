import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/recap/Card';
import { DARK, PLAIN, TAN } from '@/components/recap/look';
import { NATIVE, StillProvider, useReducedMotion } from '@/components/recap/motion';
import { ShareCard } from '@/components/recap/ShareCard';
import { IconButton } from '@/components/ui/Button';
import { Txt } from '@/components/ui/Txt';
import { cardText, cardsFor, type MyRecap } from '@/lib/recap';
import { Space } from '@/theme';

const lookOf = (id: string, index: number) => (id === 'share' ? PLAIN : index % 2 ? TAN : DARK);

/**
 * A year as a stack of cards: tap, swipe, use the arrows or the arrow keys. Nothing moves
 * on by itself, so there's no rush to read it.
 */
export function Story({ recap, onClose }: { recap: MyRecap; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const cards = useMemo(() => cardsFor(recap), [recap]);
  const [{ at, from }, setPlace] = useState({ at: 0, from: 0 });
  const index = Math.min(at, cards.length - 1);
  const id = cards[index];
  const look = lookOf(id, index);
  const before = lookOf(cards[Math.min(from, cards.length - 1)], from);

  const drag = useRef(new Animated.Value(0)).current;
  const wipe = useRef(new Animated.Value(0)).current;
  const latest = useRef({ go: (_: number) => {}, still });

  const go = (step: number) => {
    const next = index + step;
    if (next < 0 || next >= cards.length) return;
    drag.setValue(0);
    if (!still) {
      wipe.setValue(step * width);
      Animated.timing(wipe, { toValue: 0, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
    }
    setPlace({ at: next, from: index });
    // Android and the web read out what changed by themselves.
    const { label, title, detail } = cardText(cards[next], recap);
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(`${label}: ${title}. ${detail}`);
  };
  latest.current = { go, still };

  const swipe = useMemo(() => {
    const back = () => Animated.spring(drag, { toValue: 0, useNativeDriver: NATIVE }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5,
      onPanResponderMove: (_, { dx }) => {
        if (!latest.current.still) drag.setValue(dx * 0.5);
      },
      onPanResponderRelease: (_, { dx, vx }) => {
        back();
        if (Math.abs(dx) > 50 || Math.abs(vx) > 0.4) latest.current.go(dx < 0 ? 1 : -1);
      },
      onPanResponderTerminate: back,
    });
  }, [drag]);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const press = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight') latest.current.go(1);
      else if (e.key === 'ArrowLeft') latest.current.go(-1);
      else if (e.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, []);

  if (still == null) return <View style={[styles.fill, { backgroundColor: DARK.back }]} />;
  const last = index === cards.length - 1;
  return (
    <StillProvider value={still}>
      <View style={[styles.fill, styles.clip, { backgroundColor: before.back }]} {...swipe.panHandlers}>
        <StatusBar style={look === DARK ? 'light' : 'dark'} />
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: look.back, transform: [{ translateX: wipe }] }]} />
        <View style={[styles.column, { paddingTop: Math.max(insets.top, Space.md) }]}>
          <View style={styles.bar} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {cards.map((card, i) => (
              <View key={card} style={[styles.step, { backgroundColor: i <= index ? look.tile : look.empty }]} />
            ))}
          </View>
          <View style={styles.top}>
            <Txt variant="strong" style={{ color: look.soft }}>
              {recap.year}
            </Txt>
            <IconButton icon="close" label="Close" color={look.ink} onPress={onClose} />
          </View>
        </View>

        <Animated.View style={[styles.fill, { transform: [{ translateX: drag }] }]}>
          <ScrollView key={id} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
            {id === 'share' ? (
              <View style={[styles.column, styles.body]}>
                <ShareCard recap={recap} />
              </View>
            ) : (
              // Only a shortcut: the arrows below do the same and are what screen readers get.
              <Pressable
                accessible={false}
                focusable={false}
                tabIndex={-1}
                style={styles.press}
                onPress={(e) => go(e.nativeEvent.pageX < width * 0.3 ? -1 : 1)}
              >
                <View style={[styles.column, styles.body]} accessibilityLiveRegion="polite">
                  <Card id={id} recap={recap} look={look} />
                </View>
              </Pressable>
            )}
          </ScrollView>
        </Animated.View>

        <View style={[styles.column, styles.foot, { paddingBottom: Math.max(insets.bottom, Space.md) }]}>
          {index > 0 ? <IconButton icon="arrow-back" label="Previous card" color={look.ink} onPress={() => go(-1)} /> : <View style={styles.gap} />}
          <Txt variant="meta" style={{ color: look.soft }} accessibilityLabel={`Card ${index + 1} of ${cards.length}`}>
            {index + 1} of {cards.length}
          </Txt>
          {last ? (
            <IconButton icon="checkmark" label="Done" color={look.ink} onPress={onClose} />
          ) : (
            <IconButton icon="arrow-forward" label="Next card" color={look.ink} onPress={() => go(1)} />
          )}
        </View>
      </View>
    </StillProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clip: { overflow: 'hidden' },
  /** Keeps a phone's shape on a wide screen. */
  column: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: Space.xl },
  bar: { flexDirection: 'row', gap: 4 },
  step: { flex: 1, height: 4, borderRadius: 2 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginRight: -Space.md },
  scroll: { flexGrow: 1 },
  press: { flexGrow: 1, justifyContent: 'center' },
  body: { paddingVertical: Space.lg },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Space.md },
  gap: { width: 44, height: 44 },
});
