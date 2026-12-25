import type { Arrival, BusFeature } from "@ya-viene/shared";
import type { ReactNode } from "react";
import { Animated, Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { ArrivalGroup, Board } from "../lib/board";
import type { Connection } from "../data/connection";
import { describeGroup, describeProblem, featureName, featuresOf, formatWait, splitDestination } from "../lib/format";
import { Icon, type IconName } from "./icon";
import { useBreath, useChangeStyle } from "./motion";
import { Text } from "./text";
import { BRAND, FONT, ON_BRAND, TOUCH, useColors, useLargeText } from "./theme";

/** El cartel del ómnibus. `tall` ocupa el alto de la fila. */
export function LineBadge({ line, tall = false }: { line: string; tall?: boolean }) {
  return (
    <View style={[styles.badge, tall && styles.badgeTall]}>
      <NativeText style={[styles.badgeText, line.length > 4 && styles.badgeLong]} maxFontSizeMultiplier={1.3}>{line}</NativeText>
    </View>
  );
}

export function TypeTag({ live }: { live: boolean }) {
  const colors = useColors();
  const tone = live ? colors.live : colors.muted;
  return (
    <View style={styles.type}>
      <Icon name={live ? "live" : "clock"} size={14} color={tone} />
      <Text kind="small" style={{ color: tone }}>{live ? "En vivo" : "Horario"}</Text>
    </View>
  );
}

const FEATURE_ICONS: Record<BusFeature, IconName> = { electric: "electric", air: "air", low_floor: "lowFloor", lift: "lift" };

/** Qué tiene el ómnibus. Sin nombres, el significado va en otro lado: la etiqueta de la fila o las referencias. */
export function Features({ features, named = false }: { features: BusFeature[]; named?: boolean }) {
  const colors = useColors();
  if (features.length === 0) return null;
  return (
    <View style={[styles.features, named && styles.featuresNamed]}>
      {features.map((feature) => (
        <View key={feature} style={styles.type}>
          <Icon name={FEATURE_ICONS[feature]} size={18} color={colors.muted} />
          {named ? <Text kind="small" muted>{featureName(feature)}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Una línea hacia un destino: el próximo bien grande y los que siguen en chico. */
export function ArrivalRow({ group, now, onPress }: { group: ArrivalGroup; now: number; onPress?: () => void }) {
  const colors = useColors();
  const large = useLargeText();
  const { next, later } = group;
  const live = next.type === "live";
  const wait = formatWait(next.arrivalAt, now);
  const tone = live ? colors.live : colors.muted;
  const change = useChangeStyle(wait.value);
  const { place, via } = splitDestination(next.destination);
  const waiting = live && wait.value === "Ya" ? <Arriving /> : (
    <View style={styles.wait}>
      <Animated.View style={[styles.count, change]}>
        <NativeText style={[wait.value.length > 2 ? styles.time : styles.minutes, { color: tone }]} maxFontSizeMultiplier={1.3}>{wait.value}</NativeText>
        {wait.unit ? <Text kind="strong" style={{ color: tone }}>{wait.unit}</Text> : null}
      </Animated.View>
      <TypeTag live={live} />
    </View>
  );
  const content = (
    <>
      <LineBadge line={next.line} tall={!large} />
      {large ? waiting : null}
      <View style={[styles.middle, large && styles.below]}>
        <Text kind="strong" numberOfLines={large ? undefined : 2}>{place}</Text>
        {via ? <Text kind="small" muted numberOfLines={large ? undefined : 1}>{via}</Text> : null}
        <Features features={featuresOf([next])} />
        {later.length > 0 ? <Later arrivals={later} now={now} /> : null}
      </View>
      {large ? null : waiting}
    </>
  );
  const style = [styles.row, large && styles.rowLarge];
  const label = describeGroup(group, now);
  if (!onPress) return <View style={style} accessible accessibilityLabel={label}>{content}</View>;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [style, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

/** El ómnibus está llegando: es el único arribo con relleno, para que se vea de lejos. */
function Arriving() {
  const colors = useColors();
  const breath = useBreath(0.35);
  return (
    <View style={[styles.arriving, { backgroundColor: colors.live }]}>
      <NativeText style={[styles.arrivingText, { color: colors.onLive }]} maxFontSizeMultiplier={1.3}>Ya</NativeText>
      <View style={styles.type}>
        <Animated.View style={breath}><Icon name="live" size={14} color={colors.onLive} /></Animated.View>
        <Text kind="small" style={{ color: colors.onLive }}>En vivo</Text>
      </View>
    </View>
  );
}

function Later({ arrivals, now }: { arrivals: Arrival[]; now: number }) {
  const colors = useColors();
  return (
    <View style={styles.later}>
      <Text kind="small" muted>Luego</Text>
      {arrivals.map((arrival, i) => {
        const live = arrival.type === "live";
        const { value, unit } = formatWait(arrival.arrivalAt, now);
        const following = arrivals[i + 1];
        // «10 11 min»: la unidad va solo en el último que se cuenta en minutos.
        const showUnit = unit && !(following && formatWait(following.arrivalAt, now).unit);
        return (
          <View key={arrival.vehicleId ?? arrival.arrivalAt} style={styles.laterItem}>
            {live ? <Icon name="live" size={12} color={colors.live} /> : null}
            <Text kind="small" style={{ color: live ? colors.live : colors.muted, fontVariant: ["tabular-nums"] }}>{showUnit ? `${value} ${unit}` : value}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.edge, boxShadow: colors.shadow }]}>{children}</View>;
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: useColors().border }} />;
}

/** `quiet` es para lo que acompaña: el amarillo queda para la acción principal. */
export function Button({ label, onPress, icon, quiet = false }: { label: string; onPress: () => void; icon?: ReactNode; quiet?: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.button, quiet ? { borderWidth: 1.5, borderColor: colors.border } : { backgroundColor: BRAND }, pressed && styles.shrink]}
    >
      {icon}
      <NativeText style={[styles.buttonText, { color: quiet ? colors.text : ON_BRAND }]}>{label}</NativeText>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, accessibilityLabel }: { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ selected }} onPress={onPress}
      style={({ pressed }) => [styles.chip, { backgroundColor: selected ? BRAND : colors.surface, borderColor: selected ? BRAND : colors.border }, pressed && styles.shrink]}
    >
      <Text kind="strong" style={selected ? { color: ON_BRAND } : undefined}>{label}</Text>
    </Pressable>
  );
}

export function Notice({ icon, children }: { icon: IconName; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.notice, { backgroundColor: colors.surface, borderColor: colors.edge }]} accessibilityRole="alert">
      <Icon name={icon} size={20} color={colors.text} />
      <Text kind="small" style={styles.grow}>{children}</Text>
    </View>
  );
}

/** Explica por qué no hay datos en vivo. Si todo anda bien, no ocupa lugar. */
export function StatusNotices({ connection, board }: { connection: Connection; board: Board | undefined }) {
  const problem = describeProblem(connection, board);
  return (
    <>
      {board?.simulated ? <Notice icon="alert">Datos de prueba: estos ómnibus son simulados.</Notice> : null}
      {problem ? <Notice icon={connection === "offline" ? "offline" : connection === "down" ? "alert" : "clock"}>{problem}</Notice> : null}
      {board?.special ? <Notice icon="info">Hoy rige un horario especial que todavía no se publicó. Los horarios pueden variar y puede haber menos ómnibus.</Notice> : null}
      {board?.suburbanApproximate ? <Notice icon="info">El horario de hoy de las líneas suburbanas es aproximado: no hay uno publicado para esta fecha.</Notice> : null}
    </>
  );
}

export const styles = StyleSheet.create({
  grow: { flex: 1 },
  pressed: { opacity: 0.65 },
  shrink: { opacity: 0.85, transform: [{ scale: 0.96 }] },
  badge: { minWidth: 64, minHeight: 44, paddingHorizontal: 8, borderRadius: 8, backgroundColor: BRAND, alignItems: "center", justifyContent: "center" },
  badgeTall: { width: 68, alignSelf: "stretch", minHeight: 60, borderRadius: 10 },
  badgeText: { fontFamily: FONT.bold, fontSize: 26, lineHeight: 30, color: ON_BRAND, textAlign: "center", fontVariant: ["tabular-nums"] },
  badgeLong: { fontSize: 20, lineHeight: 23 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12 },
  rowLarge: { flexWrap: "wrap", justifyContent: "space-between" },
  middle: { flex: 1, gap: 2 },
  below: { flexBasis: "100%" },
  type: { flexDirection: "row", alignItems: "center", gap: 4 },
  features: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingVertical: 2 },
  featuresNamed: { columnGap: 14, rowGap: 4 },
  wait: { alignItems: "flex-end" },
  arriving: { alignItems: "center", borderRadius: 10, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 6 },
  arrivingText: { fontFamily: FONT.bold, fontSize: 34, lineHeight: 36 },
  count: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  minutes: { fontFamily: FONT.bold, fontSize: 46, lineHeight: 48, fontVariant: ["tabular-nums"] },
  time: { fontFamily: FONT.bold, fontSize: 32, lineHeight: 40, fontVariant: ["tabular-nums"] },
  later: { flexDirection: "row", flexWrap: "wrap", columnGap: 8 },
  laterItem: { flexDirection: "row", alignItems: "center", gap: 3 },
  card: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 12 },
  button: { minHeight: 52, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  buttonText: { fontFamily: FONT.bold, fontSize: 17 },
  chip: { minHeight: TOUCH, minWidth: 56, borderRadius: 24, borderWidth: 1.5, paddingHorizontal: 16, paddingVertical: 8, alignItems: "center", justifyContent: "center" },
  notice: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
});
