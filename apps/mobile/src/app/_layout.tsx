import { Barlow_500Medium } from "@expo-google-fonts/barlow/500Medium";
import { Barlow_600SemiBold } from "@expo-google-fonts/barlow/600SemiBold";
import { Barlow_700Bold } from "@expo-google-fonts/barlow/700Bold";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider, type ErrorBoundaryProps } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { View } from "react-native";
import { queryClient, watchConnection } from "../data/connection";
import { useStaticSync } from "../data/static";
import { useReduceMotion } from "../ui/motion";
import { Button } from "../ui/parts";
import { StateMessage } from "../ui/state";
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

/** Un error inesperado en una pantalla no deja la app en blanco. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const colors = useColors();
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: colors.background }}>
      <StateMessage icon="alert" route="cut" title="Algo falló" action={<Button label="Reintentar" onPress={() => void retry()} />}>
        Es un error de la app. Tus favoritos siguen guardados.
      </StateMessage>
    </View>
  );
}

function Screens() {
  const reduceMotion = useReduceMotion();
  const colors = useColors();
  const isDark = useIsDark();
  useStaticSync();
  const base = isDark ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: isDark ? BRAND : colors.text, background: colors.background, card: colors.background, text: colors.text, border: colors.border } }}>
      {/* La hora y la batería van siempre sobre el cartel amarillo. En iPhone manda `statusBarStyle`: sin él, en modo oscuro quedan blancas. */}
      <StatusBar style="dark" />
      <Stack screenOptions={{ statusBarStyle: "dark", animation: reduceMotion ? "fade" : "default", headerTitleStyle: { fontFamily: FONT.semibold, fontSize: 18 }, headerShadowVisible: false, headerBackButtonDisplayMode: "minimal", headerTintColor: ON_BRAND, headerStyle: { backgroundColor: BRAND } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="stop/[id]" options={{ title: "Parada" }} />
        <Stack.Screen name="line/[line]" options={{ title: "Línea" }} />
        <Stack.Screen name="lugar" options={{ title: "Lugar" }} />
        <Stack.Screen name="acerca" options={{ title: "" }} />
        <Stack.Screen name="destino" options={{ title: "Cómo llegar" }} />
        <Stack.Screen name="viaje" options={{ title: "Cómo llegar" }} />
        <Stack.Screen name="privacidad" options={{ title: "Privacidad" }} />
      </Stack>
    </ThemeProvider>
  );
}
