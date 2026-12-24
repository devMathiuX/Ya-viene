import type { ComponentProps, ReactNode } from "react";
import { ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BRAND, FONT, ON_BRAND } from "./theme";

interface Props {
  title: string;
  /** Va a la derecha del título. */
  aside?: ReactNode;
  /** Va debajo del título, dentro del cartel. */
  sign?: ReactNode;
  /** Pantalla de una pestaña: no tiene encabezado del sistema ni barra inferior propia. */
  tab?: boolean;
  children: ReactNode;
  refreshControl?: ComponentProps<typeof ScrollView>["refreshControl"];
}

/** Un cartel amarillo fijo, como el del frente del ómnibus, y el contenido que se desplaza debajo. */
export function Screen({ title, aside, sign, tab = false, children, refreshControl }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <View style={[styles.sign, { paddingTop: tab ? insets.top + 14 : 0 }]}>
        <View style={styles.inner}>
          <View style={styles.heading}>
            <NativeText accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.4}>{title}</NativeText>
            {aside}
          </View>
          {sign}
        </View>
      </View>
      <ScrollView
        refreshControl={refreshControl} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.inner, styles.content, { paddingBottom: (tab ? 0 : insets.bottom) + 32 }]}
      >
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  sign: { backgroundColor: BRAND, paddingBottom: 16 },
  inner: { paddingHorizontal: 16, width: "100%", maxWidth: 640, alignSelf: "center" },
  heading: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  title: { flexShrink: 1, fontFamily: FONT.bold, fontSize: 32, lineHeight: 36, color: ON_BRAND },
  content: { gap: 12, paddingTop: 16 },
});
