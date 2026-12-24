import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "./icon";
import { Divider, styles as shared } from "./parts";
import { Text } from "./text";
import { BRAND, useColors } from "./theme";

interface Props {
  id: string;
  name: string;
  detail: string;
  line?: string;
  /** Dibuja el recorrido al costado: dónde queda la parada en él. */
  route?: "first" | "middle" | "last";
}

export function StopLink({ id, name, detail, line, route }: Props) {
  const colors = useColors();
  const router = useRouter();
  return (
    <>
      <Pressable
        accessibilityRole="link" accessibilityLabel={`${name}. ${detail}`} style={({ pressed }) => [styles.row, pressed && shared.pressed]}
        onPress={() => router.push({ pathname: "/stop/[id]", params: { id, ...(line ? { line } : {}) } })}
      >
        {route ? (
          <View style={styles.route}>
            <View style={[styles.track, { top: route === "first" ? "50%" : 0, bottom: route === "last" ? "50%" : 0 }]} />
            <View style={[styles.dot, { borderColor: colors.text, backgroundColor: route === "middle" ? colors.background : BRAND }]} />
          </View>
        ) : null}
        <View style={styles.text}>
          <Text kind="strong">{name}</Text>
          <Text kind="small" muted numberOfLines={2}>{detail}</Text>
        </View>
        <Icon name="next" size={20} color={colors.muted} />
      </Pressable>
      {route ? null : <Divider />}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 64 },
  text: { flex: 1, paddingVertical: 10 },
  route: { alignSelf: "stretch", width: 24, marginRight: 6, alignItems: "center", justifyContent: "center" },
  track: { position: "absolute", width: 6, backgroundColor: BRAND },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 3 },
});
