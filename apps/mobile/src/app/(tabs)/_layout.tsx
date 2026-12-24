import { Tabs } from "expo-router/js-tabs";
import { StyleSheet, View, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "../../ui/icon";
import { BRAND, FONT, ON_BRAND, useColors } from "../../ui/theme";

const icon = (name: IconName) => ({ color, focused }: { color: ColorValue; focused: boolean }) => (
  <View style={[styles.icon, focused && { backgroundColor: BRAND }]}>
    <Icon name={name} color={focused ? ON_BRAND : String(color)} />
  </View>
);

export default function TabsLayout() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: colors.text, tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { height: 66 + bottom, backgroundColor: colors.surface, borderTopColor: colors.border }, tabBarLabelStyle: { fontFamily: FONT.semibold, fontSize: 13 }, tabBarIconStyle: { width: 60, height: 32 }, tabBarItemStyle: { paddingTop: 6 },
    }}>
      <Tabs.Screen name="index" options={{ title: "Inicio", tabBarIcon: icon("home") }} />
      <Tabs.Screen name="mapa" options={{ title: "Mapa", tabBarIcon: icon("map") }} />
      <Tabs.Screen name="buscar" options={{ title: "Buscar", tabBarIcon: icon("search") }} />
      <Tabs.Screen name="acerca" options={{ title: "Acerca de", tabBarIcon: icon("info") }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  icon: { width: 60, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
