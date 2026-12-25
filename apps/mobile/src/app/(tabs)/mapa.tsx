import { decodePolyline, isSuburban } from "@ya-viene/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useNow } from "../../data/arrivals";
import { useConnection, type Connection } from "../../data/connection";
import { useLocation } from "../../data/location";
import { searchIndexOf, stopsIn, useStaticData, type StaticData } from "../../data/static";
import { useVehicles } from "../../data/vehicles";
import { featuresOf, splitDestination, stopLabel } from "../../lib/format";
import type { MapState } from "../../lib/map-messages";
import { directionThrough, isInArea, toPairs } from "../../lib/map-view";
import { search } from "../../lib/search";
import { directionsOf, findStop, linesAt, shapeOf, stopsOf } from "../../lib/static-db";
import { describeAge, type LiveBuses } from "../../lib/vehicles";
import { FirstDownload } from "../../ui/download";
import { Icon } from "../../ui/icon";
import { CityMap, type Camera } from "../../ui/map/city-map";
import { Button, Card, Chip, Features, LineBadge, styles as shared } from "../../ui/parts";
import { Screen, Sign } from "../../ui/screen";
import { SearchField } from "../../ui/search-field";
import { Text } from "../../ui/text";
import { ON_BRAND, TOUCH, useColors, useIsDark } from "../../ui/theme";

const OSM_URL = "https://www.openstreetmap.org/copyright";
/** Lo que tapan los paneles, para encuadrar el recorrido en lo que queda libre. */
const PADDING = { top: 64, bottom: 150 };

/** `line` y `to`: recorrido a mostrar. `stop`: parada a encuadrar. `at` distingue dos pedidos iguales. */
type Params = { line?: string; to?: string; stop?: string; at?: string };

export default function MapTab() {
  const data = useStaticData();
  return data ? <LineMap data={data} /> : <Screen tab title="Mapa"><FirstDownload /></Screen>;
}

function LineMap({ data }: { data: StaticData }) {
  const params = useLocalSearchParams<Params>();
  // Otra línea u otra parada empieza de cero: sin nada tocado y con el encuadre que corresponde.
  const asked = [params.line, params.to, params.stop, params.at].join("/");
  const [tapped, setTapped] = useState<{ asked: string; stopId?: string; busId?: string }>();
  const [here, setHere] = useState<{ asked: string; count: number }>();
  const [text, setText] = useState("");
  const router = useRouter();
  const colors = useColors();
  const dark = useIsDark();
  const now = useNow();
  const connection = useConnection();
  const location = useLocation();

  const directions = params.line ? directionsOf(data.db, params.line) : [];
  const direction = directions.find(({ destination }) => destination === params.to) ?? directions[0];
  const line = direction && params.line;
  const live = useVehicles(line, direction?.destination, now);

  const stops = useMemo(() => toPairs(stopsIn(data)), [data]);
  const variantId = direction?.variantId;
  const route = useMemo(() => (variantId === undefined ? null : {
    path: decodePolyline(shapeOf(data.db, variantId)), stopIds: stopsOf(data.db, variantId).map(({ id }) => id),
  }), [data, variantId]);
  const buses = useMemo(() => (live?.buses ?? []).map(({ id, position }) => ({ id, at: position })), [live]);
  const point = useMemo(() => (location.point ? [location.point.lng, location.point.lat] as [number, number] : null), [location.point]);

  const touched = tapped?.asked === asked ? tapped : undefined;
  const lookingForMe = here?.asked === asked ? here : undefined;
  const outside = lookingForMe !== undefined && location.point !== undefined && !isInArea(location.point);
  /** Por qué no se puede mostrar dónde está. Tocar algo en el mapa la reemplaza. */
  const problem = !lookingForMe || touched ? undefined
    : outside ? "Estás fuera de la zona del mapa, que llega a Montevideo, Canelones y el sur de San José."
    : location.status === "off" ? "No pudimos obtener tu ubicación. Revisá que esté encendida."
    : undefined;
  const bus = live?.buses.find(({ id }) => id === touched?.busId);
  const stopId = touched ? touched.stopId : params.stop;
  const stop = stopId === undefined ? undefined : findStop(data.db, stopId);
  const state: MapState = { dark, stops, route, buses, here: point, selectedBus: bus?.id ?? null, selectedStop: stop?.id ?? null };

  const target = params.stop === undefined ? undefined : findStop(data.db, params.stop);
  const camera: Camera | undefined = lookingForMe && point && !outside ? { key: `aca/${lookingForMe.count}`, points: [point], zoom: 15.5 }
    : target ? { key: asked, points: [[target.lng, target.lat]], zoom: 16 }
    : route ? { key: asked, points: route.path }
    : undefined;

  const open = (next: Params) => {
    setText("");
    router.setParams({ line: undefined, to: undefined, stop: undefined, at: String(Date.now()), ...next });
  };
  const locate = () => {
    setTapped(undefined);
    setHere({ asked, count: (here?.count ?? 0) + 1 });
    if (location.status === "blocked") void Linking.openSettings();
    else if (location.status !== "checking") void location.request();
  };

  const found = text.trim() ? search(searchIndexOf(data), text).lines : [];
  return (
    <View style={styles.screen}>
      {line ? (
        <Sign tab title={`${line} a ${splitDestination(direction.destination).place}`} aside={
          <Pressable accessibilityRole="button" accessibilityLabel="Quitar la línea del mapa" onPress={() => open({})} style={styles.close}>
            <Icon name="close" size={26} color={ON_BRAND} />
          </Pressable>
        } />
      ) : <Sign tab title="Mapa" sign={<SearchField value={text} onChange={setText} label="Número de línea" placeholder="Elegí una línea" />} />}
      <View style={styles.screen}>
        <CityMap state={state} camera={camera} padding={PADDING} onPress={({ stopId, busId }) => setTapped({ asked, stopId, busId })} />
        {line && directions.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.top} contentContainerStyle={styles.chips}>
            {directions.map(({ destination }) => (
              <Chip key={destination} label={destination} accessibilityLabel={`Hacia ${destination}`} selected={destination === direction.destination} onPress={() => open({ line, to: destination })} />
            ))}
          </ScrollView>
        ) : null}
        {text.trim() && !line ? (
          <View style={[styles.top, styles.results, { backgroundColor: colors.background }]}>
            {found.length === 0 ? <Text muted>No encontramos la línea «{text.trim()}».</Text> : found.map((each) => (
              <Pressable key={each} accessibilityRole="button" accessibilityLabel={`Ver la línea ${each}`} onPress={() => open({ line: each })} style={({ pressed }) => pressed && shared.pressed}>
                <LineBadge line={each} />
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={styles.bottom} pointerEvents="box-none">
          <View style={styles.tools} pointerEvents="box-none">
            <Pressable accessibilityRole="link" accessibilityLabel="Datos del mapa: OpenStreetMap" onPress={() => void Linking.openURL(OSM_URL)} style={styles.credit}>
              <Text style={[styles.creditText, { backgroundColor: colors.background }]}>© OpenStreetMap</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button" accessibilityLabel="Mostrar dónde estoy" onPress={locate}
              style={({ pressed }) => [styles.locate, { backgroundColor: colors.surface, borderColor: colors.border }, pressed && shared.pressed]}
            >
              <Icon name="locate" color={colors.text} />
            </Pressable>
          </View>
          <Card>
            <View style={styles.panel}>
              {bus && live ? (
                <>
                  <Row icon={<Icon name="live" size={22} color={colors.live} />} title={`Línea ${line} a ${bus.destination}`} detail={`${describeAge(bus.at, live.now)}${live.simulated ? " · simulado" : ""}`} />
                  <Features named features={featuresOf([bus])} />
                </>
              ) : problem ? <Text muted>{problem}</Text> : stop ? (
                <>
                  <View>
                    <Text kind="strong">{stop.name}</Text>
                    <Text kind="small" muted>{stopLabel(stop.id)}</Text>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.stripContent}>
                    {linesAt(data.db, stop.id).map((each) => (
                      <Chip key={each} label={each} accessibilityLabel={`Ver la línea ${each} en el mapa`} selected={each === line} onPress={() => open({ line: each, to: directionThrough(data.db, each, stop.id)?.destination, stop: stop.id })} />
                    ))}
                  </ScrollView>
                  <Button label="Ver cuándo viene" onPress={() => router.push({ pathname: "/stop/[id]", params: { id: stop.id, ...(line && route?.stopIds.includes(stop.id) ? { line } : {}) } })} />
                </>
              ) : line && variantId !== undefined && isSuburban(variantId) ? <Text muted>Las líneas suburbanas no informan dónde está cada ómnibus. Tocá una parada para ver los horarios.</Text>
                : line ? <LineStatus live={live} connection={connection} />
                : <Text muted>Elegí una línea para ver sus ómnibus, o acercá el mapa y tocá una parada.</Text>}
            </View>
          </Card>
        </View>
      </View>
    </View>
  );
}

function LineStatus({ live, connection }: { live: LiveBuses | undefined; connection: Connection }) {
  const colors = useColors();
  if (!live) return <Text muted>Buscando ómnibus…</Text>;
  if (live.status === "none") {
    return (
      <Row
        icon={<Icon name="alert" size={22} color={colors.muted} />} title="Sin datos en vivo"
        detail={connection === "offline" ? "Estás sin conexión. El recorrido y las paradas están guardados en el teléfono." : connection === "down" ? "El servidor no responde. El recorrido y las paradas están guardados en el teléfono." : "No sabemos dónde están los ómnibus en este momento."}
      />
    );
  }
  const count = live.buses.length;
  if (count === 0) return <Text muted>No hay ómnibus en vivo hacia este destino en este momento.</Text>;
  return (
    <Row
      icon={<Icon name="live" size={22} color={colors.live} />} title={`${count} ómnibus en vivo`}
      detail={live.simulated ? "Datos de prueba: estos ómnibus son simulados." : "Tocá un ómnibus o una parada."}
    />
  );
}

function Row({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return (
    <View style={styles.row}>
      {icon}
      <View style={shared.grow}>
        <Text kind="strong">{title}</Text>
        <Text kind="small" muted>{detail}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  close: { width: TOUCH, height: TOUCH, margin: -8, alignItems: "center", justifyContent: "center" },
  top: { position: "absolute", top: 0, left: 0, right: 0 },
  chips: { gap: 8, padding: 12 },
  results: { flexDirection: "row", flexWrap: "wrap", gap: 10, padding: 16 },
  bottom: { position: "absolute", bottom: 12, left: 12, right: 12, maxWidth: 616, alignSelf: "center", gap: 8 },
  tools: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  credit: { minHeight: TOUCH, justifyContent: "flex-end" },
  creditText: { fontSize: 12, lineHeight: 16, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  locate: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  panel: { gap: 12, paddingVertical: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  strip: { marginHorizontal: -12, flexGrow: 0 },
  stripContent: { gap: 8, paddingHorizontal: 12 },
});
