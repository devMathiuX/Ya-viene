import { useRouter, type Href } from "expo-router";
import { useState, type ComponentRef, type Ref } from "react";
import { Pressable, StyleSheet, Text as NativeText, TextInput, View } from "react-native";
import { Icon } from "./icon";
import { styles as shared } from "./parts";
import { FONT, ON_BRAND, TOUCH, useColors } from "./theme";

interface Props {
  value: string;
  onChange: (text: string) => void;
  label: string;
  placeholder: string;
  autoFocus?: boolean;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

/** Campo de búsqueda, para ir dentro del cartel amarillo. */
export function SearchField({ value, onChange, label, placeholder, autoFocus = false, ref }: Props) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, { backgroundColor: colors.surface, borderColor: focused ? ON_BRAND : colors.surface }]}>
      <Icon name="search" size={22} color={colors.muted} />
      <TextInput
        ref={ref} autoFocus={autoFocus} value={value} onChangeText={onChange} accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={colors.muted}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        autoCorrect={false} autoCapitalize="none" returnKeyType="search" style={[styles.input, { color: colors.text }]}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Borrar" onPress={() => onChange("")} style={styles.clear}>
          <Icon name="close" size={20} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Se ve como el campo, pero lleva a la pantalla donde se escribe. */
export function SearchLink({ label, href }: { label: string; href: Href }) {
  const colors = useColors();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="search" accessibilityLabel={label} onPress={() => router.push(href)}
      style={({ pressed }) => [styles.field, { backgroundColor: colors.surface, borderColor: colors.surface }, pressed && shared.pressed]}
    >
      <Icon name="search" size={22} color={colors.muted} />
      <NativeText style={[styles.link, { color: colors.muted }]}>{label}</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 2, borderRadius: 14, paddingLeft: 14, minHeight: 56, marginTop: 12 },
  input: { flex: 1, fontFamily: FONT.semibold, fontSize: 18, minHeight: 52, paddingRight: 14, outlineStyle: "solid", outlineWidth: 0 },
  link: { flex: 1, fontFamily: FONT.semibold, fontSize: 18, paddingRight: 14 },
  clear: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
});
