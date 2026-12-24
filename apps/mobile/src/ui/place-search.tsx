import { useDeferredValue, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View, type TextInput } from "react-native";
import { addressIndex } from "../data/address";
import { stopsIn, useStaticData } from "../data/static";
import { searchPlaces } from "../lib/address";
import type { Place } from "../lib/place";
import { Icon, type IconName } from "./icon";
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
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const complete = (next: string) => {
    setText(next);
    field.current?.focus();
  };
  return (
    <View style={styles.box}>
      <SearchField ref={field} value={text} onChange={setText} label={label} placeholder={placeholder} autoFocus={autoFocus} />
      {query ? <Results query={query} onPick={onPick} onComplete={complete} /> : children}
    </View>
  );
}

function Results({ query, onPick, onComplete }: { query: string; onPick: (place: Place) => void; onComplete: (text: string) => void }) {
  const data = useStaticData();
  const found = searchPlaces(addressIndex(), data ? stopsIn(data) : [], query);
  if (found.length === 0) return <Card><StateMessage icon="search" route="cut" title={`No encontramos «${query}»`}>Revisá cómo está escrito, o probá con un cruce de calles.</StateMessage></Card>;
  return (
    <View>
      {found.map((item, i) => item.kind === "place"
        ? <PlaceRow key={i} icon={item.icon} name={item.place.name} detail={item.place.detail} onPress={() => onPick(item.place)} />
        // Completa lo escrito y deja seguir con el número o la esquina.
        : <PlaceRow key={i} icon="route" name={item.name} detail={item.more} onPress={() => onComplete(`${item.name} `)} />)}
    </View>
  );
}

export function PlaceRow({ icon, name, detail, onPress }: { icon: IconName; name: string; detail?: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={detail ? `${name}. ${detail}` : name} onPress={onPress} style={({ pressed }) => [styles.row, pressed && shared.pressed]}>
        <Icon name={icon} color={colors.muted} />
        <View style={shared.grow}>
          <Text kind="strong">{name}</Text>
          {detail ? <Text kind="small" muted>{detail}</Text> : null}
        </View>
      </Pressable>
      <Divider />
    </>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64, paddingVertical: 8 },
});
