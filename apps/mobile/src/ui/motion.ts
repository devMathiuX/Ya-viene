import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform } from "react-native";

/** En el navegador no hay animaciones nativas. */
const useNativeDriver = Platform.OS !== "web";
const CHANGE_MS = 220;
const BREATH_MS = 900;

/** ¿El teléfono pide reducir movimiento? Hasta saberlo, no se anima nada. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    let current = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => current && setReduce(value));
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => {
      current = false;
      listener.remove();
    };
  }, []);
  return reduce;
}

/** Entra desde abajo cuando `value` cambia, para que se note que el número es otro. La primera vez no se mueve. */
export function useChangeStyle(value: string) {
  const reduce = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(1));
  const shown = useRef(value);
  useLayoutEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    if (reduce) return;
    progress.setValue(0);
    const animation = Animated.timing(progress, { toValue: 1, duration: CHANGE_MS, easing: Easing.out(Easing.cubic), useNativeDriver });
    animation.start();
    return () => {
      animation.stop();
      progress.setValue(1);
    };
  }, [value, reduce, progress]);
  return { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] };
}

/** Va y viene despacio: señala que algo está pasando ahora. */
export function useBreath(lowest: number): { opacity: Animated.Value } {
  const reduce = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduce) return;
    const step = (toValue: number) => Animated.timing(opacity, { toValue, duration: BREATH_MS, easing: Easing.inOut(Easing.quad), useNativeDriver });
    const loop = Animated.loop(Animated.sequence([step(lowest), step(1)]));
    loop.start();
    return () => {
      loop.stop();
      opacity.setValue(1);
    };
  }, [reduce, lowest, opacity]);
  return { opacity };
}
