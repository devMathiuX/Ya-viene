import { useLocalSearchParams, useRouter } from "expo-router";
import { usePlaces } from "../data/places";
import { useTrips } from "../data/trips";
import { isSamePlace } from "../lib/history";
import { parsePlace, pick, planHref, type Place } from "../lib/place";
import { savedAt } from "../lib/places";
import { PlaceRow, PlaceSearch } from "../ui/place-search";
import { Screen } from "../ui/screen";
import { Text } from "../ui/text";

const RECENT = 5;

/** Elige a dónde ir. Con `to` ya elegido, elige desde dónde; con `from`, cambia el destino y conserva el origen. */
export default function Destination() {
  const params = useLocalSearchParams<{ to?: string; from?: string }>();
  const router = useRouter();
  const places = usePlaces();
  const trips = useTrips();
  const to = parsePlace(params.to);
  const from = parsePlace(params.from);
  const open = (place: Place) => router.dismissTo(to ? planHref(to, place) : planHref(place, from));
  // Los lugares guardados ya están arriba.
  const recent = trips.map((trip) => trip.to).filter((place, i, all) => !savedAt(places, place) && !isSamePlace(place, to) && all.findIndex((other) => isSamePlace(other, place)) === i).slice(0, RECENT);
  return (
    <Screen title={to ? "¿Desde dónde salís?" : "¿A dónde vas?"}>
      <PlaceSearch autoFocus onPick={open}>
        {to ? <PlaceRow icon="locate" name="Mi ubicación" detail="No sale del teléfono" onPress={() => router.dismissTo(planHref(to))} /> : null}
        {places.filter((place) => !isSamePlace(place, to)).map((place) => <PlaceRow key={place.id} icon={place.icon} name={place.label} detail={place.name} onPress={() => open(pick(place))} />)}
        {recent.map((place) => <PlaceRow key={`${place.lng}/${place.lat}`} icon="clock" name={place.name} detail={place.detail} onPress={() => open(place)} />)}
        <Text kind="small" muted>Escribí una calle con número, un cruce o un lugar. Lo que buscás no sale del teléfono.</Text>
      </PlaceSearch>
    </Screen>
  );
}
