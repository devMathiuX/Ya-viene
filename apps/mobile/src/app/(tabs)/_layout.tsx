import { Tabs } from "expo-router/js-tabs";
import type { ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "../../ui/icon";
import { FONT, useColors } from "../../ui/theme";

const icon = (name: IconName) => ({ color }: { color: ColorValue }) => <Icon name={name} color={String(color)} />;

export default function TabsLayout() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: colors.text, tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { height: 58 + bottom, backgroundColor: colors.surface, borderTopColor: colors.border }, tabBarLabelStyle: { fontFamily: FONT.semibold, fontSize: 12 },
    }}>
      <Tabs.Screen name="index" options={{ title: "Inicio", tabBarIcon: icon("home") }} />
      <Tabs.Screen name="buscar" options={{ title: "Buscar", tabBarIcon: icon("search") }} />
      <Tabs.Screen name="acerca" options={{ title: "Acerca de", tabBarIcon: icon("info") }} />
    </Tabs>
  );
}
