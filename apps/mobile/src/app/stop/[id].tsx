import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useBoard, useNow } from "../../data/arrivals";
import { useConnection } from "../../data/connection";
import { toggle, useFavorites } from "../../data/favorites";
import { scheduleOf, useStaticData } from "../../data/static";
import { rememberStop } from "../../data/trips";
import { groupArrivals, onlyLines } from "../../lib/board";
import { isFavorite } from "../../lib/favorites";
import { describeEmpty, featuresOf, formatTime } from "../../lib/format";
import { directionThrough } from "../../lib/map-view";
import { compareLines, findStop, linesAt } from "../../lib/static-db";
import { FirstDownload } from "../../ui/download";
import { Icon } from "../../ui/icon";
import { ArrivalRow, Button, Card, Chip, Divider, Features, StatusNotices } from "../../ui/parts";
import { Screen } from "../../ui/screen";
import { LoadingRows, StateMessage } from "../../ui/state";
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
  const groups = arrivals && groupArrivals(arrivals);
  const saved = isFavorite(favorites, id);
  const empty = describeEmpty(board, scheduleOf(data, id), now, filter);

  useEffect(() => {
    if (name) rememberStop(id, name);
  }, [id, name]);

  if (data && !name && !board && !loading) {
    return <Screen title={`Parada ${id}`}><Stack.Screen options={{ title: `Parada ${id}` }} /><Card><StateMessage icon="search" route="cut" title="No encontramos la parada" action={<Button label="Buscar otra" onPress={() => router.dismissTo("/buscar")} />}>{`La parada ${id} no figura en los datos de la Intendencia.`}</StateMessage></Card></Screen>;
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
        <>
          {board ? (
            <View style={styles.when}>
              <Text kind="heading" accessibilityRole="header">Próximos</Text>
              {board.updatedAt !== undefined || board.arrivals.length > 0 ? (
                <Text kind="small" muted style={styles.updated}>
                  {board.updatedAt !== undefined ? `Actualizado a las ${formatTime(board.updatedAt)}` : "Según el horario guardado"}
                </Text>
              ) : null}
            </View>
          ) : null}
          <Card>
            {groups?.map((group, i) => (
              <View key={`${group.next.line}/${group.next.destination}`}>
                {i > 0 ? <Divider /> : null}
                <ArrivalRow group={group} now={board!.now} />
              </View>
            ))}
            {arrivals?.length ? null : !arrivals && loading ? <LoadingRows count={4} /> : (
              <StateMessage
                icon={empty.kind === "none" ? "sleep" : empty.kind === "expired" ? "clock" : connection === "offline" ? "offline" : "bus"} route="cut" title={empty.title}
                action={filter && empty.kind === "none" ? <Button quiet label="Ver todas las líneas" onPress={() => setFilter(undefined)} /> : undefined}
              >
                {empty.detail}
              </StateMessage>
            )}
          </Card>
          <Features named features={featuresOf(groups?.map(({ next }) => next) ?? [])} />
        </>
      )}
      {data && name ? (
        <Button
          quiet label="Ver en el mapa" icon={<Icon name="map" size={20} color={colors.text} />}
          onPress={() => router.dismissTo({ pathname: "/mapa", params: { stop: id, at: String(Date.now()), ...(filter ? { line: filter, to: directionThrough(data.db, filter, id)?.destination } : {}) } })}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  star: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  /** Llega hasta los bordes de la pantalla: se nota que hay más. */
  strip: { marginHorizontal: -16, flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: 16 },
  when: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 12, marginTop: 4 },
  updated: { fontVariant: ["tabular-nums"] },
});
