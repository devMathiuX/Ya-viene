import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useBoard, useNow } from "../../data/arrivals";
import { useConnection } from "../../data/connection";
import { toggle, useFavorites } from "../../data/favorites";
import { scheduleOf, useStaticData } from "../../data/static";
import { groupArrivals, isExpired, onlyLines } from "../../lib/board";
import { isFavorite } from "../../lib/favorites";
import { formatTime } from "../../lib/format";
import { directionThrough } from "../../lib/map-view";
import { compareLines, findStop, linesAt } from "../../lib/static-db";
import { FirstDownload } from "../../ui/download";
import { Icon } from "../../ui/icon";
import { ArrivalRow, Button, Card, Chip, Divider, StatusNotices } from "../../ui/parts";
import { Screen } from "../../ui/screen";
import { Text } from "../../ui/text";
import { ON_BRAND, TOUCH, useColors } from "../../ui/theme";

export default function StopScreen() {
  const { id, line: initial } = useLocalSearchParams<{ id: string; line?: string }>();
  const colors = useColors();
  const router = useRouter();
  const now = useNow();
  const data = useStaticData();
  const favorites = useFavorites();
  const connection = useConnection();
  const { board, loading, refresh } = useBoard(id, now);
  const [filter, setFilter] = useState(initial);
  const [pulling, setPulling] = useState(false);

  const name = (data && findStop(data.db, id)?.name) ?? favorites.find(({ stopId }) => stopId === id)?.stopName;
  const lines = [...new Set([...(data ? linesAt(data.db, id) : []), ...(board?.arrivals.map(({ line }) => line) ?? [])])].sort(compareLines);
  const arrivals = board && onlyLines(board.arrivals, filter ? [filter] : undefined);
  const saved = isFavorite(favorites, id);
  const schedule = scheduleOf(data, id);
  const expired = board?.source === "phone" && schedule !== undefined && isExpired(schedule, now);

  if (data && !name && !board && !loading) {
    return <Screen title="No está"><Stack.Screen options={{ title: `Parada ${id}` }} /><Text muted>No encontramos la parada {id}.</Text></Screen>;
  }
  return (
    <Screen title={name ?? `Parada ${id}`} refreshControl={
      <RefreshControl refreshing={pulling} tintColor={colors.text} onRefresh={() => {
        setPulling(true);
        void refresh().finally(() => setPulling(false));
      }} />
    }>
      <Stack.Screen options={{
        title: `Parada ${id}`,
        headerRight: () => name === undefined ? null : (
          <Pressable
            accessibilityRole="button" accessibilityLabel={saved ? "Quitar la parada de favoritos" : "Guardar la parada en favoritos"} accessibilityState={{ selected: saved }}
            onPress={() => toggle(id, name)} style={styles.star}
          >
            <Icon name="star" size={28} color={ON_BRAND} fill={saved ? ON_BRAND : "none"} />
          </Pressable>
        ),
      }} />
      <StatusNotices connection={connection} board={board} />
      {lines.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.strip} contentContainerStyle={styles.chips}>
          <Chip label="Todas" selected={!filter} onPress={() => setFilter(undefined)} />
          {lines.map((line) => <Chip key={line} label={line} accessibilityLabel={`Línea ${line}`} selected={filter === line} onPress={() => setFilter(filter === line ? undefined : line)} />)}
        </ScrollView>
      ) : null}
      {filter && name ? (
        <Button
          quiet label={isFavorite(favorites, id, filter) ? `Quitar la ${filter} de favoritos` : `Guardar solo la ${filter}`} onPress={() => toggle(id, name, filter)}
          icon={<Icon name="star" size={20} color={colors.text} fill={isFavorite(favorites, id, filter) ? colors.text : "none"} />}
        />
      ) : null}
      {!arrivals && !data && !loading ? <FirstDownload /> : (
        <Card>
          {arrivals && groupArrivals(arrivals).map((group, i) => (
            <View key={`${group.next.line}/${group.next.destination}`}>
              {i > 0 ? <Divider /> : null}
              <ArrivalRow group={group} now={board!.now} />
            </View>
          ))}
          {arrivals?.length ? null : (
            <Text muted style={styles.empty}>
              {!arrivals ? (loading ? "Buscando arribos…" : "Sin datos por ahora.")
                : expired ? "Los horarios guardados vencieron. Conectate para bajar los nuevos."
                : board?.special ? "No hay ómnibus en vivo en camino."
                : `No hay ómnibus${filter ? ` de la línea ${filter}` : ""} en las próximas 3 horas.`}
            </Text>
          )}
        </Card>
      )}
      {data && name ? (
        <Button
          quiet label="Ver en el mapa" icon={<Icon name="map" size={20} color={colors.text} />}
          onPress={() => router.dismissTo({ pathname: "/mapa", params: { stop: id, at: String(Date.now()), ...(filter ? { line: filter, to: directionThrough(data.db, filter, id)?.destination } : {}) } })}
        />
      ) : null}
      {board ? (
        <Text kind="small" muted>
          {board.updatedAt !== undefined ? `Actualizado a las ${formatTime(board.updatedAt)}` : "Calculado con el horario guardado"}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  star: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  /** Llega hasta los bordes de la pantalla: se nota que hay más. */
  strip: { marginHorizontal: -16, flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: 16 },
  empty: { paddingVertical: 20 },
});
