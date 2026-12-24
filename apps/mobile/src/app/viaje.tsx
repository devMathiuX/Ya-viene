import { useLocalSearchParams } from "expo-router";
import { parsePlace } from "../lib/place";
import { Screen } from "../ui/screen";

export default function Trip() {
  const to = parsePlace(useLocalSearchParams<{ to?: string }>().to);
  return <Screen title={to?.name ?? "Cómo llegar"}>{null}</Screen>;
}
