import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Icon } from "./icon";
import { FONT, ON_BRAND, TOUCH, useColors } from "./theme";

interface Props {
  value: string;
  onChange: (text: string) => void;
  label: string;
  placeholder: string;
  autoFocus?: boolean;
}

/** Campo de búsqueda, para ir dentro del cartel amarillo. */
export function SearchField({ value, onChange, label, placeholder, autoFocus = false }: Props) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, { backgroundColor: colors.surface, borderColor: focused ? ON_BRAND : colors.surface }]}>
      <Icon name="search" size={22} color={colors.muted} />
      <TextInput
        autoFocus={autoFocus} value={value} onChangeText={onChange} accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={colors.muted}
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

const styles = StyleSheet.create({
  field: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 2, borderRadius: 14, paddingLeft: 14, minHeight: 56, marginTop: 12 },
  input: { flex: 1, fontFamily: FONT.semibold, fontSize: 18, minHeight: 52, paddingRight: 14, outlineStyle: "solid", outlineWidth: 0 },
  clear: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
});
