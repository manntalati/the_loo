import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, type StyleProp, type ViewStyle } from 'react-native';

export const NATIVE = Platform.OS !== 'web';

/** True when the phone is set to reduce motion. null while finding out. */
export function useReducedMotion(): boolean | null {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((on) => live && setReduced(on));
    const change = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      live = false;
      change?.remove();
    };
  }, []);
  return reduced;
}

const Still = createContext(false);
export const StillProvider = Still.Provider;

/** Goes from 0 to 1 when it appears, or is just 1 with reduced motion. */
function useEntrance(delay: number, duration: number) {
  const still = useContext(Still);
  const value = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) return value.setValue(1);
    const move = Animated.timing(value, { toValue: 1, delay, duration, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    move.start();
    return () => move.stop();
  }, [value, still, delay, duration]);
  return value;
}

interface EntranceProps {
  /** Which in a row of things arriving one after another. */
  order?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

/** Fades and lifts into place. */
export function Rise({ order = 0, style, children }: EntranceProps) {
  const value = useEntrance(120 + order * 90, 420);
  const translateY = value.interpolate({ inputRange: [0, 1], outputRange: [28, 0] });
  return <Animated.View style={[style, { opacity: value, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** Drops into its slot like a tile being laid. */
export function Lay({ order = 0, style, children }: EntranceProps) {
  const value = useEntrance(160 + order * 28, 260);
  const scale = value.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  return <Animated.View style={[style, { opacity: value, transform: [{ scale }] }]}>{children}</Animated.View>;
}
