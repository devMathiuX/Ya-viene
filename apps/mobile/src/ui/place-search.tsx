import { useDeferredValue, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { searchIndexOf, useStaticData } from "../data/static";
import type { Place } from "../lib/place";
import { search } from "../lib/search";
import { FirstDownload } from "./download";
import { Icon } from "./icon";
import { Card, Divider, styles as shared } from "./parts";
import { SearchField } from "./search-field";
import { StateMessage } from "./state";
import { Text } from "./text";
import { useColors } from "./theme";

interface Props {
  placeholder?: string;
  label?: string;
  autoFocus?: boolean;
  onPick: (place: Place) => void;
  /** Lo que se ve mientras no hay nada escrito. */
  children?: ReactNode;
}

/** Campo para elegir un lugar, con sus resultados debajo. Busca en el teléfono: lo escrito no se envía. */
export function PlaceSearch({ placeholder = "Calle y número, cruce o lugar", label = placeholder, autoFocus, onPick, children }: Props) {
  const [text, setText] = useState("");
  const query = useDeferredValue(text).trim();
  return (
    <View style={styles.box}>
      <SearchField value={text} onChange={setText} label={label} placeholder={placeholder} autoFocus={autoFocus} />
      {query ? <Results query={query} onPick={onPick} /> : children}
    </View>
  );
}

function Results({ query, onPick }: { query: string; onPick: (place: Place) => void }) {
  const data = useStaticData();
  const colors = useColors();
  if (!data) return <FirstDownload />;
  const places = search(searchIndexOf(data), query).stops.map(({ id, name, lng, lat }): Place => ({ name, detail: `Parada ${id}`, lng, lat }));
  if (places.length === 0) return <Card><StateMessage icon="search" route="cut" title={`No encontramos «${query}»`}>Revisá cómo está escrito o probá con un cruce de calles.</StateMessage></Card>;
  return (
    <View>
      {places.map((place) => (
        <View key={`${place.name}/${place.detail}`}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${place.name}. ${place.detail}`} onPress={() => onPick(place)} style={({ pressed }) => [styles.row, pressed && shared.pressed]}>
            <Icon name="pin" color={colors.muted} />
            <View style={shared.grow}>
              <Text kind="strong">{place.name}</Text>
              <Text kind="small" muted>{place.detail}</Text>
            </View>
          </Pressable>
          <Divider />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 8 },
});
