import type { ReactNode } from "react";
import { Animated, StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { Icon, type IconName } from "./icon";
import { useBreath } from "./motion";
import { Divider } from "./parts";
import { Text } from "./text";
import { BRAND, ON_BRAND, useColors } from "./theme";

interface Props {
  icon: IconName;
  title: string;
  children?: ReactNode;
  /** El recorrido llega entero a la parada, o se corta antes. */
  route?: "whole" | "cut";
  action?: ReactNode;
}

/** Lo que se ve en lugar de los arribos: qué pasa y qué se puede hacer. */
export function StateMessage({ icon, title, children, route = "whole", action }: Props) {
  return (
    <View style={styles.box}>
      <RouteArt icon={icon} cut={route === "cut"} />
      <View style={styles.words}>
        <Text kind="heading" style={styles.center}>{title}</Text>
        {children ? <Text muted style={styles.center}>{children}</Text> : null}
      </View>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

/** Un tramo de recorrido con la parada en el medio. */
function RouteArt({ icon, cut }: { icon: IconName; cut: boolean }) {
  const colors = useColors();
  const ends = cut ? colors.border : BRAND;
  return (
    <View style={styles.art} aria-hidden>
      <Svg width={200} height={64} viewBox="0 0 200 64" style={StyleSheet.absoluteFill}>
        <Path d={cut ? "M12 32H44M156 32h32" : "M12 32h176"} stroke={ends} strokeWidth={8} strokeLinecap="round" />
        {cut ? <Path d="M58 32h.1M142 32h.1" stroke={ends} strokeWidth={8} strokeLinecap="round" /> : null}
        <Circle cx={12} cy={32} r={7} fill={colors.surface} stroke={colors.muted} strokeWidth={3} />
        <Circle cx={188} cy={32} r={7} fill={colors.surface} stroke={colors.muted} strokeWidth={3} />
      </Svg>
      <View style={[styles.stop, cut ? { backgroundColor: colors.surface, borderColor: colors.border } : { backgroundColor: BRAND, borderColor: BRAND }]}>
        <Icon name={icon} size={30} color={cut ? colors.text : ON_BRAND} />
      </View>
    </View>
  );
}

/** El lugar de los arribos mientras llegan: evita que la pantalla salte. */
export function LoadingRows({ count, label = "Buscando arribos" }: { count: number; label?: string }) {
  const colors = useColors();
  const breath = useBreath(0.45);
  const bar = (width: number | `${number}%`, height: number) => <View style={{ width, height, borderRadius: 6, backgroundColor: colors.border }} />;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label}>
      <Animated.View style={breath}>
        {Array.from({ length: count }, (_, i) => (
          <View key={i}>
            {i > 0 ? <Divider /> : null}
            <View style={styles.row}>
              <View style={[styles.badge, { backgroundColor: colors.border }]} />
              <View style={styles.middle}>{bar(i % 2 ? "60%" : "80%", 16)}{bar("45%", 12)}</View>
              {bar(56, 38)}
            </View>
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: 18, paddingVertical: 26, paddingHorizontal: 6 },
  words: { gap: 6, alignItems: "center", maxWidth: 420 },
  center: { textAlign: "center" },
  action: { alignSelf: "stretch" },
  art: { width: 200, height: 64, alignItems: "center", justifyContent: "center" },
  stop: { width: 64, height: 64, borderRadius: 32, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12 },
  badge: { width: 68, height: 64, borderRadius: 10 },
  middle: { flex: 1, gap: 8 },
});
