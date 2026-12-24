import { useRouter } from "expo-router";
import { Linking, StyleSheet, Text as NativeText, View } from "react-native";
import { useBoard, useNow } from "../../data/arrivals";
import { useConnection } from "../../data/connection";
import { useFavorites } from "../../data/favorites";
import { useLocation } from "../../data/location";
import { scheduleOf, stopsIn, useStaticData, type StaticData } from "../../data/static";
import { groupArrivals, onlyLines, resolveBoard } from "../../lib/board";
import type { Favorite } from "../../lib/favorites";
import { formatDistance, formatTime } from "../../lib/format";
import { nearestStops, type Point } from "../../lib/geo";
import { FirstDownload } from "../../ui/download";
import { Button, Card, StatusNotices } from "../../ui/parts";
import { Screen } from "../../ui/screen";
import { StopCard } from "../../ui/stop-card";
import { Text } from "../../ui/text";
import { FONT, ON_BRAND } from "../../ui/theme";

const FAVORITE_ROWS = 3;
const NEARBY_STOPS = 5;
const NEARBY_ROWS = 2;

export default function Home() {
  const now = useNow();
  const data = useStaticData();
  const favorites = useFavorites();
  return (
    <Screen tab title="Ya Viene" aside={<NativeText style={styles.clock} maxFontSizeMultiplier={1.4}>{formatTime(now)}</NativeText>}>
      {favorites.length > 0 ? <Favorites favorites={favorites} now={now} /> : null}
      {data && favorites.length === 0 ? <FirstSteps /> : null}
      {data ? <Nearby data={data} now={now} hidden={favorites.map(({ stopId }) => stopId)} /> : <FirstDownload />}
    </Screen>
  );
}

function Favorites({ favorites, now }: { favorites: Favorite[]; now: number }) {
  // El aviso es el mismo para todas las paradas: se toma de la primera.
  const { board } = useBoard(favorites[0]!.stopId, now);
  return (
    <>
      <StatusNotices connection={useConnection()} board={board} />
      <Text kind="heading" accessibilityRole="header">Favoritos</Text>
      {favorites.map((favorite) => <FavoriteCard key={favorite.stopId} favorite={favorite} now={now} />)}
    </>
  );
}

function FavoriteCard({ favorite: { stopId, stopName, lines }, now }: { favorite: Favorite; now: number }) {
  const { board, loading } = useBoard(stopId, now);
  const groups = board && groupArrivals(onlyLines(board.arrivals, lines)).slice(0, FAVORITE_ROWS);
  const detail = lines ? `Parada ${stopId} · ${lines.length === 1 ? "línea" : "líneas"} ${lines.join(", ")}` : `Parada ${stopId}`;
  return (
    <StopCard
      stopId={stopId} name={stopName} detail={detail} now={board?.now ?? now} groups={groups ?? (loading ? undefined : [])}
      empty={board ? "No hay ómnibus en las próximas 3 horas." : "Sin datos por ahora."}
    />
  );
}

/** Se calcula en el teléfono y no se consulta al servidor: pedirle estas paradas sería contarle dónde estás. */
function Nearby({ data, now, hidden }: { data: StaticData; now: number; hidden: string[] }) {
  const { status, point, request } = useLocation();
  return (
    <>
      <Text kind="heading" accessibilityRole="header" style={styles.section}>Cerca tuyo</Text>
      {point ? <NearbyStops data={data} now={now} hidden={hidden} point={point} />
        : status === "checking" ? <Text muted>Buscando tu ubicación…</Text>
        : (
          <Card>
            <View style={styles.box}>
              <Text>
                {status === "off" ? "No pudimos encontrar tu ubicación. Fijate si está prendida."
                  : status === "blocked" ? "La ubicación está bloqueada para esta app. Podés permitirla desde los ajustes, o buscar tu parada."
                  : "Permití la ubicación para ver las paradas que tenés más cerca. No sale del teléfono."}
              </Text>
              {status === "blocked" ? <Button quiet label="Abrir ajustes" onPress={() => void Linking.openSettings()} />
                : <Button quiet label={status === "off" ? "Reintentar" : "Usar mi ubicación"} onPress={() => void request()} />}
            </View>
          </Card>
        )}
    </>
  );
}

function NearbyStops({ data, now, hidden, point }: { data: StaticData; now: number; hidden: string[]; point: Point }) {
  const nearest = nearestStops(stopsIn(data).filter(({ id }) => !hidden.includes(id)), point, NEARBY_STOPS);
  if (nearest.length === 0) return <Text muted>No hay paradas a menos de 1,5 km. Buscá una por línea, número o cruce.</Text>;
  return (
    <>
      <Text kind="small" muted>Horario teórico. Tocá una parada para verla en vivo.</Text>
      {nearest.map(({ stop, meters }) => {
        const board = resolveBoard(undefined, scheduleOf(data, stop.id), now);
        return (
          <StopCard
            key={stop.id} stopId={stop.id} name={stop.name} detail={`Parada ${stop.id} · a ${formatDistance(meters)}`}
            groups={board ? groupArrivals(board.arrivals).slice(0, NEARBY_ROWS) : []} now={now}
            empty={board?.special ? "Hoy no hay horario publicado. Tocá para ver si hay ómnibus en vivo." : "No hay ómnibus en las próximas 3 horas."}
          />
        );
      })}
    </>
  );
}

function FirstSteps() {
  const router = useRouter();
  return (
    <Card>
      <View style={styles.box}>
        <Text kind="heading">Elegí una parada</Text>
        <Text muted>Guardala con la estrella y la ves acá apenas abrís la app.</Text>
        <Button label="Buscar parada o línea" onPress={() => router.navigate("/buscar")} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  clock: { fontFamily: FONT.semibold, fontSize: 24, lineHeight: 30, color: ON_BRAND, fontVariant: ["tabular-nums"] },
  section: { marginTop: 16 },
  box: { gap: 12, paddingVertical: 16 },
});
