import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useConnection } from "../data/connection";
import { useStaticSync } from "../data/static";
import { Button, Card } from "./parts";
import { Text } from "./text";
import { useColors } from "./theme";

/** Primera apertura: todavía no hay paradas ni horarios en el teléfono. */
export function FirstDownload() {
  const colors = useColors();
  const connection = useConnection();
  const { isError, isPaused, refetch } = useStaticSync();
  const waiting = !isError && !isPaused;
  return (
    <Card>
      <View style={styles.box}>
        {waiting ? <ActivityIndicator color={colors.text} /> : null}
        <Text kind="strong">{waiting ? "Bajando paradas y horarios" : "Faltan las paradas y los horarios"}</Text>
        <Text muted style={styles.center}>
          {waiting ? "Es una sola vez. Después funciona sin conexión."
            : connection === "offline" ? "Conectate a internet una vez para bajarlos." : "El servidor no responde. Probá de nuevo en un rato."}
        </Text>
        {waiting ? null : <Button label="Reintentar" onPress={() => void refetch()} />}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: 10, paddingVertical: 24 },
  center: { textAlign: "center" },
});
