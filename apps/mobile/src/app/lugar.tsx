import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { removePlace, savePlace, usePlaces } from "../data/places";
import { pick, type Place } from "../lib/place";
import { PLACE_ICONS, PRESETS, type PlaceIcon } from "../lib/places";
import { Icon } from "../ui/icon";
import { Button, Card, styles as shared } from "../ui/parts";
import { PlaceSearch } from "../ui/place-search";
import { Screen } from "../ui/screen";
import { Text } from "../ui/text";
import { BRAND, FONT, ON_BRAND, TOUCH, useColors } from "../ui/theme";

const ICONS = Object.entries(PLACE_ICONS) as [PlaceIcon, string][];
const MAX_LABEL = 30;

/** Agrega un lugar o cambia uno guardado: dónde queda, cómo se llama y con qué ícono se ve. */
export default function PlaceScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const colors = useColors();
  const saved = usePlaces().find((place) => place.id === id);
  const preset = PRESETS.find((each) => each.id === id);
  const [place, setPlace] = useState<Place | undefined>(saved);
  const [searching, setSearching] = useState(!saved);
  const [label, setLabel] = useState(saved?.label ?? preset?.label ?? "");
  const [icon, setIcon] = useState<PlaceIcon>(saved?.icon ?? preset?.icon ?? "star");
  const title = saved ? `Editar ${saved.label}` : preset ? `Agregar ${preset.label.toLowerCase()}` : "Agregar un lugar";

  if (!place || searching) {
    return (
      <Screen title={title}>
        <Stack.Screen options={{ title: "Lugar" }} />
        <PlaceSearch autoFocus onPick={(picked) => {
          setPlace(picked);
          setSearching(false);
        }} />
        {place ? <Button quiet label="Dejar la que estaba" onPress={() => setSearching(false)} /> : null}
      </Screen>
    );
  }

  const save = () => {
    savePlace({ id: id ?? String(Date.now()), label: label.trim() || place.name, icon, ...pick(place) });
    router.back();
  };
  return (
    <Screen title={title}>
      <Stack.Screen options={{ title: "Lugar" }} />
      <Card>
        <Pressable accessibilityRole="button" accessibilityLabel={`${place.name}. Cambiar la dirección`} onPress={() => setSearching(true)} style={({ pressed }) => [styles.address, pressed && shared.pressed]}>
          <Icon name="pin" color={colors.muted} />
          <View style={shared.grow}>
            <Text kind="strong">{place.name}</Text>
            {place.detail ? <Text kind="small" muted>{place.detail}</Text> : null}
          </View>
          <Text kind="small" muted>Cambiar</Text>
        </Pressable>
      </Card>
      <Text kind="heading" accessibilityRole="header" style={styles.section}>Nombre</Text>
      <TextInput
        value={label} onChangeText={setLabel} maxLength={MAX_LABEL} accessibilityLabel="Nombre del lugar" placeholder="Por ejemplo, Lo de Ana" placeholderTextColor={colors.muted}
        returnKeyType="done" style={[styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]}
      />
      <Text kind="heading" accessibilityRole="header" style={styles.section}>Ícono</Text>
      <View style={styles.icons}>
        {ICONS.map(([each, name]) => {
          const selected = each === icon;
          return (
            <Pressable
              key={each} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected }} onPress={() => setIcon(each)}
              style={({ pressed }) => [styles.icon, { backgroundColor: selected ? BRAND : colors.surface, borderColor: selected ? BRAND : colors.border }, pressed && shared.shrink]}
            >
              <Icon name={each} size={26} color={selected ? ON_BRAND : colors.text} />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.actions}>
        <Button label="Guardar" onPress={save} />
        {saved ? <Button quiet label="Quitar este lugar" onPress={() => {
          removePlace(saved.id);
          router.back();
        }} /> : null}
      </View>
      <Text kind="small" muted>Tus lugares quedan solo en este teléfono.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  address: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 12, paddingHorizontal: 2 },
  section: { marginTop: 8 },
  input: { minHeight: 56, borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, fontFamily: FONT.semibold, fontSize: 18 },
  icons: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  icon: { width: TOUCH + 8, height: TOUCH + 8, borderRadius: 16, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  actions: { gap: 10, marginTop: 12 },
});
