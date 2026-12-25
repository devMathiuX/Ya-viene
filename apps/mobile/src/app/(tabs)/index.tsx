import { useRouter } from "expo-router";
import { Linking, Pressable, StyleSheet } from "react-native";
import { useBoard, useNow } from "../../data/arrivals";
import { useConnection } from "../../data/connection";
import { useFavorites } from "../../data/favorites";
import { useLocation } from "../../data/location";
import { scheduleOf, stopsIn, useStaticData, type StaticData } from "../../data/static";
import { useStopVisits, useTrips } from "../../data/trips";
import { groupArrivals, onlyLines, resolveBoard } from "../../lib/board";
import type { Favorite } from "../../lib/favorites";
import { describeEmpty, formatDistance, stopLabel } from "../../lib/format";
import { nearestStops, type Point } from "../../lib/geo";
import { mostViewed, splitTrips } from "../../lib/history";
import { FirstDownload } from "../../ui/download";
import { Button, Card, StatusNotices, styles as shared } from "../../ui/parts";
import { Places } from "../../ui/places";
import { Screen } from "../../ui/screen";
import { SearchLink } from "../../ui/search-field";
import { LoadingRows, StateMessage } from "../../ui/state";
import { StopCard } from "../../ui/stop-card";
import { Text } from "../../ui/text";
import { TOUCH } from "../../ui/theme";
import { Trips } from "../../ui/trips";

const TRIPS = 3;
const FAVORITE_ROWS = 3;
const VIEWED_STOPS = 3;
const NEARBY_STOPS = 5;
/** Filas de una parada que muestra solo el horario. */
const SCHEDULE_ROWS = 2;

/** Arriba, a dónde ir; abajo, cuándo pasa el ómnibus. */
export default function Home() {
  const now = useNow();
  const router = useRouter();
  const data = useStaticData();
  const favorites = useFavorites();
  const { frequent, recent } = splitTrips(useTrips(), TRIPS);
  const favoriteIds = favorites.map(({ stopId }) => stopId);
  const viewed = mostViewed(useStopVisits(), favoriteIds, VIEWED_STOPS);
  return (
    <Screen tab sign={<SearchLink label="¿A dónde vas?" href="/destino" />}>
      <Trips title="Viajes frecuentes" trips={frequent} />
      <Places />
      <Trips title="Últimos viajes" trips={recent} />
      {favorites.length > 0 ? <Favorites favorites={favorites} now={now} /> : null}
      {data && viewed.length > 0 ? (
        <>
          <Text kind="heading" accessibilityRole="header" style={styles.section}>Las paradas que más mirás</Text>
          <ScheduleHint />
          {viewed.map(({ stopId, stopName }) => <ScheduleCard key={stopId} data={data} stopId={stopId} name={stopName} detail={stopLabel(stopId)} now={now} />)}
        </>
      ) : null}
      {data && favorites.length + viewed.length === 0 ? <FirstSteps /> : null}
      {data ? <Nearby data={data} now={now} hidden={[...favoriteIds, ...viewed.map(({ stopId }) => stopId)]} /> : <FirstDownload />}
      <Pressable accessibilityRole="link" onPress={() => router.push("/acerca")} style={({ pressed }) => [styles.about, pressed && shared.pressed]}>
        <Text kind="small" muted>Acerca de y privacidad</Text>
      </Pressable>
    </Screen>
  );
}

function Favorites({ favorites, now }: { favorites: Favorite[]; now: number }) {
  // El aviso es el mismo para todas las paradas: se toma de la primera.
  const { board } = useBoard(favorites[0]!.stopId, now);
  return (
    <>
      <StatusNotices connection={useConnection()} board={board} />
      <Text kind="heading" accessibilityRole="header" style={styles.section}>Paradas favoritas</Text>
      {favorites.map((favorite) => <FavoriteCard key={favorite.stopId} favorite={favorite} now={now} />)}
    </>
  );
}

function FavoriteCard({ favorite: { stopId, stopName, lines }, now }: { favorite: Favorite; now: number }) {
  const { board, loading } = useBoard(stopId, now);
  const schedule = scheduleOf(useStaticData(), stopId);
  const groups = board && groupArrivals(onlyLines(board.arrivals, lines)).slice(0, FAVORITE_ROWS);
  const detail = lines ? `${stopLabel(stopId)} · ${lines.length === 1 ? "línea" : "líneas"} ${lines.join(", ")}` : stopLabel(stopId);
  return (
    <StopCard
      stopId={stopId} name={stopName} detail={detail} now={board?.now ?? now} groups={groups ?? (loading ? undefined : [])}
      empty={describeEmpty(board, schedule, now, lines?.length === 1 ? lines[0] : undefined).detail}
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
        : status === "checking" ? <Card><LoadingRows count={2} label="Buscando tu ubicación" /></Card>
        : (
          <Card>
            {status === "blocked" ? (
              <StateMessage icon="lock" route="cut" title="La ubicación está bloqueada" action={<Button quiet label="Abrir ajustes" onPress={() => void Linking.openSettings()} />}>
                Podés permitirla desde los ajustes, o buscar tu parada por línea, número o cruce.
              </StateMessage>
            ) : status === "off" ? (
              <StateMessage icon="pin" route="cut" title="No encontramos tu ubicación" action={<Button quiet label="Reintentar" onPress={() => void request()} />}>
                Fijate si está prendida. Mientras tanto podés buscar tu parada.
              </StateMessage>
            ) : (
              <StateMessage icon="pin" title="Mirá las paradas más cercanas" action={<Button quiet label="Usar mi ubicación" onPress={() => void request()} />}>
                Tu ubicación no sale del teléfono.
              </StateMessage>
            )}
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
      <ScheduleHint />
      {nearest.map(({ stop, meters }) => (
        <ScheduleCard key={stop.id} data={data} stopId={stop.id} name={stop.name} detail={`${stopLabel(stop.id)} · a ${formatDistance(meters)}`} now={now} />
      ))}
    </>
  );
}

function ScheduleHint() {
  return <Text kind="small" muted>Horario teórico. Tocá una parada para verla en vivo.</Text>;
}

/** Una parada con el horario guardado en el teléfono, sin consultar al servidor. */
function ScheduleCard({ data, stopId, name, detail, now }: { data: StaticData; stopId: string; name: string; detail: string; now: number }) {
  const schedule = scheduleOf(data, stopId);
  const board = resolveBoard(undefined, schedule, now);
  return (
    <StopCard
      stopId={stopId} name={name} detail={detail} now={now} groups={board ? groupArrivals(board.arrivals).slice(0, SCHEDULE_ROWS) : []}
      empty={board?.special ? "Hoy no hay horario publicado. Tocá para ver si hay ómnibus en vivo." : describeEmpty(board, schedule, now).detail}
    />
  );
}

function FirstSteps() {
  const router = useRouter();
  return (
    <Card>
      <StateMessage icon="star" title="Elegí una parada" action={<Button label="Buscar parada o línea" onPress={() => router.navigate("/buscar")} />}>
        Guardala con la estrella y la ves acá apenas abrís la app.
      </StateMessage>
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 16 },
  about: { alignSelf: "center", minHeight: TOUCH, justifyContent: "center", paddingHorizontal: 16, marginTop: 8 },
});
