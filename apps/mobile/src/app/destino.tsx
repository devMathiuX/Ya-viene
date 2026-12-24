import { useRouter } from "expo-router";
import { planHref } from "../lib/place";
import { PlaceSearch } from "../ui/place-search";
import { Screen } from "../ui/screen";

export default function Destination() {
  const router = useRouter();
  return (
    <Screen title="¿A dónde vas?">
      <PlaceSearch autoFocus onPick={(place) => router.replace(planHref(place))} />
    </Screen>
  );
}
