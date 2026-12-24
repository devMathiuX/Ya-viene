import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { usePlaces } from "../data/places";
import type { Trip } from "../lib/history";
import { planHref } from "../lib/place";
import { savedAt } from "../lib/places";
import { Icon } from "./icon";
import { Card, Divider, styles as shared } from "./parts";
import { Text } from "./text";
import { useColors } from "./theme";

/** Viajes ya hechos. Tocar uno vuelve a calcular cómo ir, con los horarios de ahora. */
export function Trips({ title, trips }: { title: string; trips: Trip[] }) {
  const router = useRouter();
  const colors = useColors();
  const places = usePlaces();
  if (trips.length === 0) return null;
  return (
    <>
      <Text kind="heading" accessibilityRole="header" style={styles.title}>{title}</Text>
      <Card>
        {trips.map(({ to, from }, i) => {
          const saved = savedAt(places, to);
          const name = saved?.label ?? to.name;
          const detail = from ? `Desde ${savedAt(places, from)?.label ?? from.name}` : "Desde donde estés";
          return (
            <View key={`${to.lat}/${to.lng}/${from?.lat}/${from?.lng}`}>
              {i > 0 ? <Divider /> : null}
              <Pressable accessibilityRole="link" accessibilityLabel={`Cómo llegar a ${name}. ${detail}`} onPress={() => router.push(planHref(to, from))} style={({ pressed }) => [styles.row, pressed && shared.pressed]}>
                <Icon name={saved?.icon ?? "route"} color={colors.muted} />
                <View style={shared.grow}>
                  <Text kind="strong" numberOfLines={2}>{name}</Text>
                  <Text kind="small" muted numberOfLines={1}>{detail}</Text>
                </View>
                <Icon name="next" size={20} color={colors.muted} />
              </Pressable>
            </View>
          );
        })}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64, paddingVertical: 10, paddingHorizontal: 2 },
});
