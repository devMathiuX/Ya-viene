import type { ComponentProps, ReactNode } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Pantalla con desplazamiento. `top` deja lugar para la barra de estado cuando no hay encabezado. */
export function Screen({ top = false, children, refreshControl }: { top?: boolean; children: ReactNode; refreshControl?: ComponentProps<typeof ScrollView>["refreshControl"] }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      refreshControl={refreshControl} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={[styles.content, { paddingTop: top ? insets.top + 16 : 8, paddingBottom: (top ? 0 : insets.bottom) + 28 }]}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingHorizontal: 16, width: "100%", maxWidth: 640, alignSelf: "center" },
});
