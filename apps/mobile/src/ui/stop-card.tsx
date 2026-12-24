import type { Arrival } from "@ya-viene/shared";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { ArrivalRow, Card, Divider, styles as shared } from "./parts";
import { Icon } from "./icon";
import { Text } from "./text";
import { TOUCH, useColors } from "./theme";

interface Props {
  stopId: string;
  name: string;
  detail: string;
  /** `undefined`: todavía no hay datos guardados ni del servidor. */
  arrivals: Arrival[] | undefined;
  now: number;
  empty: string;
}

/** Una parada con sus próximos arribos. */
export function StopCard({ stopId, name, detail, arrivals, now, empty }: Props) {
  const colors = useColors();
  const router = useRouter();
  return (
    <Card>
      <Pressable
        accessibilityRole="link" accessibilityLabel={`${name}. ${detail}`} style={({ pressed }) => [styles.head, pressed && shared.pressed]}
        onPress={() => router.push({ pathname: "/stop/[id]", params: { id: stopId } })}
      >
        <View style={shared.grow}>
          <Text kind="strong">{name}</Text>
          <Text kind="small" muted>{detail}</Text>
        </View>
        <Icon name="next" size={20} color={colors.muted} />
      </Pressable>
      {arrivals?.map((arrival) => (
        <View key={`${arrival.variantId}/${arrival.vehicleId ?? arrival.arrivalAt}`}>
          <Divider />
          <ArrivalRow arrival={arrival} now={now} />
        </View>
      ))}
      {arrivals?.length ? null : (
        <>
          <Divider />
          <Text kind="small" muted style={styles.empty}>{arrivals ? empty : "Buscando arribos…"}</Text>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: TOUCH, paddingVertical: 10 },
  empty: { paddingVertical: 14 },
});
