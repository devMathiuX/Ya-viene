import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { formatTime } from "../lib/format";
import { BADGES, describeJourney, describeTransfers, durationOf, isTiny, lineOf, linesText, stepsOf, walkMinutes, type Step } from "../lib/journey";
import type { Badge, Journey, Network } from "../lib/planner";
import { Icon } from "./icon";
import { Card, Divider, LineBadge, styles as shared } from "./parts";
import { Text } from "./text";
import { BRAND, ON_BRAND, TOUCH, useColors } from "./theme";

interface Props {
  network: Network;
  journey: Journey;
  badges: Badge[];
  destination: string;
  open: boolean;
  onToggle: () => void;
}

/** Una forma de llegar. Cerrada resume; abierta muestra los pasos. */
export function JourneyCard({ network, journey, badges, destination, open, onToggle }: Props) {
  const colors = useColors();
  return (
    <Card>
      <Pressable
        accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={describeJourney(network, journey, badges)} onPress={onToggle}
        style={({ pressed }) => [styles.summary, pressed && shared.pressed]}
      >
        {badges.length > 0 ? (
          <View style={styles.wrap}>
            {badges.map((badge) => <View key={badge} style={[styles.badge, { borderColor: colors.live }]}><Text kind="small" style={{ color: colors.live }}>{BADGES[badge]}</Text></View>)}
          </View>
        ) : null}
        <View style={styles.head}>
          <Text kind="heading" style={styles.numbers}>{durationOf(journey)}</Text>
          <Text kind="strong" style={styles.numbers}>{formatTime(journey.leaveAt)} a {formatTime(journey.arriveAt)}</Text>
        </View>
        <Chain network={network} journey={journey} />
        <View style={styles.foot}>
          <Text kind="small" muted style={shared.grow}>{describeTransfers(journey.rides)}</Text>
          <Text kind="small" muted>{open ? "Ocultar pasos" : "Ver pasos"}</Text>
          <View style={{ transform: [{ rotate: open ? "-90deg" : "90deg" }] }}><Icon name="next" size={16} color={colors.muted} /></View>
        </View>
      </Pressable>
      {open ? (
        <>
          <Divider />
          <View style={styles.steps}>
            {stepsOf(network, journey, destination).map((step, i, all) => <StepRow key={step.key} step={step} network={network} first={i === 0} last={i === all.length - 1} />)}
          </View>
        </>
      ) : null}
    </Card>
  );
}

/** Los tramos en fila: a pie, línea, línea, a pie. */
function Chain({ network, journey }: { network: Network; journey: Journey }) {
  const colors = useColors();
  const legs = journey.legs.filter((leg) => leg.kind === "ride" || !isTiny(leg));
  return (
    <View style={[styles.wrap, styles.chain]}>
      {legs.map((leg, i) => (
        <View key={i} style={styles.link}>
          {leg.kind === "ride" ? <LineBadge line={lineOf(network, leg)} /> : (
            <View style={styles.walk}>
              <Icon name="walk" size={22} color={colors.muted} />
              <Text kind="small" muted style={styles.numbers}>{walkMinutes(leg)} min</Text>
            </View>
          )}
          {i < legs.length - 1 ? <Icon name="next" size={14} color={colors.muted} /> : null}
        </View>
      ))}
    </View>
  );
}

function StepRow({ step, network, first, last }: { step: Step; network: Network; first: boolean; last: boolean }) {
  const colors = useColors();
  const router = useRouter();
  const { leg } = step;
  const stop = leg && network.stops[leg.from]!;
  const also = leg ? linesText(network, leg) : "";
  return (
    <View style={styles.step}>
      <Text kind="small" muted style={[styles.numbers, styles.time]}>{step.time}</Text>
      <View style={styles.rail}>
        {first ? null : <View style={[styles.track, styles.above, { backgroundColor: colors.border }]} />}
        {last ? null : <View style={[styles.track, styles.under, { backgroundColor: leg ? BRAND : colors.border }]} />}
        <View style={[styles.dot, { backgroundColor: leg ? BRAND : colors.surface, borderColor: leg ? BRAND : colors.border }]}>
          <Icon name={step.kind === "walk" ? "walk" : step.kind === "ride" ? "bus" : "flag"} size={18} color={leg ? ON_BRAND : colors.text} />
        </View>
      </View>
      <View style={styles.words}>
        <Text kind="strong">{step.title}</Text>
        {stop ? <Text kind="small" muted>En {stop.name}, parada {stop.id}</Text> : null}
        {also ? <Text kind="small" muted>{also}</Text> : null}
        {step.detail ? <Text kind="small" muted>{step.detail}</Text> : null}
        {leg && stop ? (
          <Pressable
            accessibilityRole="link" accessibilityLabel={`Ver cuándo viene el ${lineOf(network, leg)} a ${stop.name}`}
            onPress={() => router.push({ pathname: "/stop/[id]", params: { id: stop.id, line: lineOf(network, leg) } })}
            style={({ pressed }) => [styles.live, pressed && shared.pressed]}
          >
            <Icon name="live" size={18} color={colors.live} />
            <Text kind="small" style={{ color: colors.live }}>Ver cuándo viene</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 10, paddingVertical: 14, paddingHorizontal: 2 },
  wrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  chain: { columnGap: 4 },
  badge: { borderWidth: 1.5, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 12 },
  numbers: { fontVariant: ["tabular-nums"] },
  link: { flexDirection: "row", alignItems: "center", gap: 4 },
  walk: { flexDirection: "row", alignItems: "center", gap: 2 },
  foot: { flexDirection: "row", alignItems: "center", gap: 6 },
  steps: { paddingTop: 14, paddingBottom: 6 },
  step: { flexDirection: "row", gap: 10 },
  time: { width: 40, paddingTop: 8 },
  rail: { width: 34, alignItems: "center" },
  track: { position: "absolute", width: 4 },
  above: { top: 0, height: 17 },
  under: { top: 17, bottom: 0 },
  dot: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  words: { flex: 1, gap: 2, paddingTop: 6, paddingBottom: 18 },
  live: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: TOUCH, alignSelf: "flex-start", paddingRight: 12 },
});
