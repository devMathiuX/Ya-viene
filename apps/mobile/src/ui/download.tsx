import { ActivityIndicator } from "react-native";
import { useConnection } from "../data/connection";
import { useStaticSync } from "../data/static";
import { Button, Card } from "./parts";
import { StateMessage } from "./state";
import { useColors } from "./theme";

/** Primera apertura: todavía no hay paradas ni horarios en el teléfono. */
export function FirstDownload() {
  const colors = useColors();
  const connection = useConnection();
  const { isError, isPaused, refetch } = useStaticSync();
  if (!isError && !isPaused) {
    return (
      <Card>
        <StateMessage icon="download" title="Bajando paradas y horarios" action={<ActivityIndicator color={colors.text} accessibilityLabel="Bajando" />}>
          Es una sola vez. Después funciona sin conexión.
        </StateMessage>
      </Card>
    );
  }
  const offline = connection === "offline";
  return (
    <Card>
      <StateMessage
        icon={offline ? "offline" : "alert"} route="cut" title={offline ? "Estás sin conexión" : "El servidor no responde"}
        action={<Button label="Reintentar" onPress={() => void refetch()} />}
      >
        {offline ? "Conectate una vez para bajar las paradas y los horarios. Después funciona sin internet." : "Todavía faltan las paradas y los horarios. Probá de nuevo en un rato."}
      </StateMessage>
    </Card>
  );
}
