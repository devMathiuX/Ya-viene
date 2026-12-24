import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import type { ArrivalGroup } from "../lib/board";
import { ArrivalRow, Card, Divider, styles as shared } from "./parts";
import { Icon } from "./icon";
import { Text } from "./text";
import { TOUCH, useColors } from "./theme";

interface Props {
  stopId: string;
  name: string;
  detail: string;
  /** `undefined`: todavía no hay datos guardados ni del servidor. */
  groups: ArrivalGroup[] | undefined;
  now: number;
  empty: string;
}

/** Una parada con sus próximos arribos. */
export function StopCard({ stopId, name, detail, groups, now, empty }: Props) {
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
      {groups?.map((group) => (
        <View key={`${group.next.line}/${group.next.destination}`}>
          <Divider />
          <ArrivalRow group={group} now={now} />
        </View>
      ))}
      {groups?.length ? null : (
        <>
          <Divider />
          <Text kind="small" muted style={styles.empty}>{groups ? empty : "Buscando arribos…"}</Text>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: TOUCH, paddingVertical: 12, paddingLeft: 2 },
  empty: { paddingVertical: 14 },
});
