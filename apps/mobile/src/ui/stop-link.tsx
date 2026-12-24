import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "./icon";
import { Divider, styles as shared } from "./parts";
import { Text } from "./text";
import { useColors } from "./theme";

export function StopLink({ id, name, detail, line }: { id: string; name: string; detail: string; line?: string }) {
  const colors = useColors();
  const router = useRouter();
  return (
    <>
      <Pressable
        accessibilityRole="link" accessibilityLabel={`${name}. ${detail}`} style={({ pressed }) => [styles.row, pressed && shared.pressed]}
        onPress={() => router.push({ pathname: "/stop/[id]", params: { id, ...(line ? { line } : {}) } })}
      >
        <View style={shared.grow}>
          <Text kind="strong">{name}</Text>
          <Text kind="small" muted numberOfLines={2}>{detail}</Text>
        </View>
        <Icon name="next" size={20} color={colors.muted} />
      </Pressable>
      <Divider />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 64, paddingVertical: 10 },
});
