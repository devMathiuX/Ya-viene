import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { usePlaces } from "../data/places";
import { planHref } from "../lib/place";
import { PRESETS, type SavedPlace } from "../lib/places";
import { Icon, type IconName } from "./icon";
import { styles as shared } from "./parts";
import { Text } from "./text";
import { BRAND, ON_BRAND, TOUCH, useColors } from "./theme";

/** Casa, trabajo y los demás lugares guardados. Tocar uno muestra cómo llegar. */
export function Places() {
  const router = useRouter();
  const places = usePlaces();
  const [wantsToEdit, setEditing] = useState(false);
  const edit = (id?: string) => router.push({ pathname: "/lugar", params: id ? { id } : {} });
  const others = places.filter(({ id }) => !PRESETS.some((preset) => preset.id === id));
  // Al quitar el último lugar no queda nada para editar.
  const editing = wantsToEdit && places.length > 0;
  const tile = (place: SavedPlace) => (
    <Tile
      key={place.id} icon={place.icon} label={place.label} filled spoken={editing ? `Editar ${place.label}` : `Cómo llegar a ${place.label}`}
      onPress={() => (editing ? edit(place.id) : router.push(planHref(place)))}
    />
  );
  return (
    <>
      <View style={styles.head}>
        <Text kind="heading" accessibilityRole="header">Tus lugares</Text>
        {places.length > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setEditing(!editing)} style={({ pressed }) => [styles.edit, pressed && shared.pressed]}>
            <Text kind="strong" muted>{editing ? "Listo" : "Editar"}</Text>
          </Pressable>
        ) : null}
      </View>
      {editing ? <Text kind="small" muted>Tocá un lugar para cambiarle el nombre, el ícono o la dirección.</Text> : null}
      <View style={styles.grid}>
        {PRESETS.map((preset) => {
          const place = places.find(({ id }) => id === preset.id);
          return place ? tile(place) : <Tile key={preset.id} icon={preset.icon} label={preset.label} hint="Agregar" spoken={`Agregar ${preset.label.toLowerCase()}`} onPress={() => edit(preset.id)} />;
        })}
        {others.map(tile)}
        <Tile icon="add" label="Otro lugar" spoken="Agregar otro lugar" onPress={() => edit()} />
      </View>
    </>
  );
}

function Tile({ icon, label, hint, spoken, filled = false, onPress }: { icon: IconName; label: string; hint?: string; spoken: string; filled?: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} onPress={onPress} style={({ pressed }) => [styles.tile, pressed && shared.pressed]}>
      <View style={[styles.circle, filled ? { backgroundColor: BRAND, borderColor: BRAND } : { borderColor: colors.border, borderStyle: "dashed" }]}>
        <Icon name={icon} size={28} color={filled ? ON_BRAND : colors.muted} />
      </View>
      <Text kind="small" numberOfLines={2} style={styles.label}>{label}</Text>
      {hint ? <Text kind="small" muted style={styles.label}>{hint}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: TOUCH },
  edit: { minHeight: TOUCH, paddingHorizontal: 8, marginRight: -8, justifyContent: "center" },
  /** Cuatro por fila. */
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 14, marginHorizontal: -4 },
  tile: { width: "25%", alignItems: "center", gap: 4, paddingHorizontal: 4 },
  circle: { width: 60, height: 60, borderRadius: 30, borderWidth: 1.5, alignItems: "center", justifyContent: "center", marginBottom: 2 },
  label: { textAlign: "center" },
});
