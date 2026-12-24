import { Barlow_500Medium } from "@expo-google-fonts/barlow/500Medium";
import { Barlow_600SemiBold } from "@expo-google-fonts/barlow/600SemiBold";
import { Barlow_700Bold } from "@expo-google-fonts/barlow/700Bold";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { queryClient, watchConnection } from "../data/connection";
import { useStaticSync } from "../data/static";
import { BRAND, FONT, ON_BRAND, useColors, useIsDark } from "../ui/theme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, failed] = useFonts({ Barlow_500Medium, Barlow_600SemiBold, Barlow_700Bold });
  const ready = loaded || failed !== null;
  useEffect(() => watchConnection(), []);
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  if (!ready) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <Screens />
    </QueryClientProvider>
  );
}

function Screens() {
  const colors = useColors();
  const isDark = useIsDark();
  useStaticSync();
  const base = isDark ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: isDark ? BRAND : colors.text, background: colors.background, card: colors.background, text: colors.text, border: colors.border } }}>
      {/* Siempre queda sobre el cartel amarillo. */}
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerTitleStyle: { fontFamily: FONT.semibold, fontSize: 18 }, headerShadowVisible: false, headerBackButtonDisplayMode: "minimal", headerTintColor: ON_BRAND, headerStyle: { backgroundColor: BRAND } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="stop/[id]" options={{ title: "Parada" }} />
        <Stack.Screen name="line/[line]" options={{ title: "Línea" }} />
        <Stack.Screen name="privacidad" options={{ title: "Privacidad" }} />
      </Stack>
    </ThemeProvider>
  );
}
