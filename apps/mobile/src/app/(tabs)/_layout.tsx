import { Tabs } from "expo-router/js-tabs";
import { StyleSheet, Text, useWindowDimensions, View, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "../../ui/icon";
import { BRAND, FONT, ON_BRAND, useColors } from "../../ui/theme";

const icon = (name: IconName) => ({ color, focused }: { color: ColorValue; focused: boolean }) => (
  <View style={[styles.icon, focused && { backgroundColor: BRAND }]}>
    <Icon name={name} color={focused ? ON_BRAND : String(color)} />
  </View>
);

const MAX_LABEL_SCALE = 1.3;
const LABEL_HEIGHT = 17;

const label = (text: string) => ({ color }: { color: ColorValue }) => <Text maxFontSizeMultiplier={MAX_LABEL_SCALE} numberOfLines={1} style={[styles.label, { color }]}>{text}</Text>;

export default function TabsLayout() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const extra = Math.max(0, Math.min(useWindowDimensions().fontScale, MAX_LABEL_SCALE) - 1) * LABEL_HEIGHT;
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: colors.text, tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { height: 66 + extra + bottom, backgroundColor: colors.surface, borderTopColor: colors.border }, tabBarIconStyle: { width: 60, height: 32 }, tabBarItemStyle: { paddingTop: 6 },
    }}>
      <Tabs.Screen name="index" options={{ title: "Inicio", tabBarLabel: label("Inicio"), tabBarIcon: icon("home") }} />
      <Tabs.Screen name="mapa" options={{ title: "Mapa", tabBarLabel: label("Mapa"), tabBarIcon: icon("map") }} />
      <Tabs.Screen name="buscar" options={{ title: "Buscar", tabBarLabel: label("Buscar"), tabBarIcon: icon("search") }} />
      <Tabs.Screen name="acerca" options={{ title: "Acerca de", tabBarLabel: label("Acerca de"), tabBarIcon: icon("info") }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: FONT.semibold, fontSize: 13, lineHeight: LABEL_HEIGHT },
  icon: { width: 60, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
