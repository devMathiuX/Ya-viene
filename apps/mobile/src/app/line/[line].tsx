import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useStaticData } from "../../data/static";
import { splitDestination } from "../../lib/format";
import { directionsOf, stopsOf } from "../../lib/static-db";
import { FirstDownload } from "../../ui/download";
import { Icon } from "../../ui/icon";
import { Button, Card, Chip } from "../../ui/parts";
import { Screen } from "../../ui/screen";
import { StateMessage } from "../../ui/state";
import { StopLink } from "../../ui/stop-link";
import { Text } from "../../ui/text";
import { useColors } from "../../ui/theme";

/** Una línea puede tener 15 destinos: al principio van los que tienen más viajes. */
const MAIN_DIRECTIONS = 4;

/** Recorrido de una línea, para encontrar la parada. */
export default function Line() {
  const { line } = useLocalSearchParams<{ line: string }>();
  const router = useRouter();
  const colors = useColors();
  const data = useStaticData();
  const directions = data ? directionsOf(data.db, line) : [];
  const [chosen, setChosen] = useState<string>();
  const [showAll, setShowAll] = useState(false);
  const direction = directions.find(({ destination }) => destination === chosen) ?? directions[0];
  return (
    <Screen title={direction ? `A ${splitDestination(direction.destination).place}` : `Línea ${line}`}>
      <Stack.Screen options={{ title: `Línea ${line}` }} />
      {!data ? <FirstDownload /> : !direction ? <Card><StateMessage icon="search" route="cut" title="No encontramos la línea" action={<Button label="Buscar otra" onPress={() => router.dismissTo("/buscar")} />}>{`La línea ${line} no figura en los datos de la Intendencia.`}</StateMessage></Card> : (
        <>
          <Text kind="heading" accessibilityRole="header">¿Hacia dónde vas?</Text>
          <View style={styles.chips}>
            {(showAll ? directions : directions.slice(0, MAIN_DIRECTIONS)).map(({ destination }) => (
              <Chip key={destination} label={destination} selected={destination === direction.destination} onPress={() => setChosen(destination)} />
            ))}
            {!showAll && directions.length > MAIN_DIRECTIONS ? <Chip label="Más destinos" selected={false} onPress={() => setShowAll(true)} /> : null}
          </View>
          <Button
            quiet label="Ver en el mapa" icon={<Icon name="map" size={20} color={colors.text} />}
            onPress={() => router.dismissTo({ pathname: "/mapa", params: { line, to: direction.destination, at: String(Date.now()) } })}
          />
          <Text kind="heading" accessibilityRole="header">Elegí una parada</Text>
          <View>
            {stopsOf(data.db, direction.variantId).map((stop, i, all) => (
              <StopLink key={`${i}/${stop.id}`} id={stop.id} name={stop.name} detail={`Parada ${stop.id}`} line={line} route={i === 0 ? "first" : i === all.length - 1 ? "last" : "middle"} />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 } });
