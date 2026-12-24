import type { Arrival } from "@ya-viene/shared";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { Board } from "../lib/board";
import type { Connection } from "../data/connection";
import { describeArrival, formatWait } from "../lib/format";
import { Icon, type IconName } from "./icon";
import { Text } from "./text";
import { BRAND, FONT, ON_BRAND, TOUCH, useColors } from "./theme";

/** El cartel del ómnibus. */
export function LineBadge({ line }: { line: string }) {
  return (
    <View style={styles.badge}>
      <NativeText style={styles.badgeText} maxFontSizeMultiplier={1.4} numberOfLines={1}>{line}</NativeText>
    </View>
  );
}

export function ArrivalRow({ arrival, now }: { arrival: Arrival; now: number }) {
  const colors = useColors();
  const live = arrival.type === "live";
  const wait = formatWait(arrival.arrivalAt, now);
  const tone = live ? colors.live : colors.muted;
  return (
    <View style={styles.row} accessible accessibilityLabel={describeArrival(arrival, now)}>
      <LineBadge line={arrival.line} />
      <View style={styles.grow}>
        <Text kind="strong" numberOfLines={2}>{arrival.destination}</Text>
        <View style={styles.type}>
          <Icon name={live ? "live" : "clock"} size={14} color={tone} />
          <Text kind="small" style={{ color: tone }}>{live ? "En vivo" : "Horario"}</Text>
        </View>
      </View>
      <View style={styles.wait}>
        <NativeText style={[styles.minutes, { color: tone }]} maxFontSizeMultiplier={1.4}>{wait.value}</NativeText>
        {wait.unit ? <Text kind="small" style={{ color: tone }}>{wait.unit}</Text> : null}
      </View>
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <View style={[styles.card, { backgroundColor: colors.surface }]}>{children}</View>;
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: useColors().border }} />;
}

export function Button({ label, onPress, icon }: { label: string; onPress: () => void; icon?: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      {icon}
      <NativeText style={styles.buttonText}>{label}</NativeText>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, accessibilityLabel }: { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ selected }} onPress={onPress}
      style={({ pressed }) => [styles.chip, { backgroundColor: selected ? BRAND : colors.surface, borderColor: selected ? BRAND : colors.border }, pressed && styles.pressed]}
    >
      <Text kind="strong" style={selected ? { color: ON_BRAND } : undefined}>{label}</Text>
    </Pressable>
  );
}

export function Notice({ icon, children }: { icon: IconName; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.notice, { borderColor: colors.border }]} accessibilityRole="alert">
      <Icon name={icon} size={20} color={colors.muted} />
      <Text kind="small" style={styles.grow}>{children}</Text>
    </View>
  );
}

/** Explica por qué no hay datos en vivo. Si todo anda bien, no ocupa lugar. */
export function StatusNotices({ connection, board }: { connection: Connection; board: Board | undefined }) {
  const fromPhone = board?.source !== "server";
  return (
    <>
      {board?.simulated ? <Notice icon="alert">Datos de prueba: estos ómnibus son simulados.</Notice> : null}
      {connection === "offline" ? <Notice icon="alert">Sin conexión. Ves el horario teórico guardado en el teléfono.</Notice>
        : connection === "down" && fromPhone ? <Notice icon="alert">El servidor no responde. Ves el horario teórico guardado en el teléfono.</Notice>
        : board && !fromPhone && board.withoutLive ? <Notice icon="clock">Sin datos en vivo. Ves el horario teórico.</Notice> : null}
      {board?.special ? <Notice icon="info">Hoy rige un horario especial que no está publicado. Puede haber menos ómnibus.</Notice> : null}
    </>
  );
}

export const styles = StyleSheet.create({
  grow: { flex: 1 },
  pressed: { opacity: 0.7 },
  badge: { minWidth: 58, minHeight: 36, paddingHorizontal: 8, borderRadius: 6, backgroundColor: BRAND, alignItems: "center", justifyContent: "center" },
  badgeText: { fontFamily: FONT.bold, fontSize: 20, color: ON_BRAND, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, paddingVertical: 8 },
  type: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  wait: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  minutes: { fontFamily: FONT.bold, fontSize: 36, lineHeight: 42, fontVariant: ["tabular-nums"] },
  card: { borderRadius: 14, paddingHorizontal: 14 },
  button: { minHeight: TOUCH, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10, backgroundColor: BRAND, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  buttonText: { fontFamily: FONT.bold, fontSize: 16, color: ON_BRAND },
  chip: { minHeight: TOUCH, minWidth: TOUCH, borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8, alignItems: "center", justifyContent: "center" },
  notice: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
});
