import { useColorScheme } from "react-native";

const dark = {
  background: "#0F1B2D",
  surface: "#1A2A40",
  text: "#F5F7FA",
  /** Texto secundario y horario teórico. */
  muted: "#A9B6C8",
  border: "#3A4F6D",
  /** Borde apenas visible de las tarjetas. En claro las separa del fondo. */
  edge: "#1A2A40",
  live: "#2ED3A3",
};

export type Colors = typeof dark;

const light: Colors = {
  background: "#F5F7FA",
  surface: "#FFFFFF",
  text: "#0F1B2D",
  muted: "#526073",
  border: "#C6D0DC",
  edge: "#E3E8EF",
  live: "#0B7A5B",
};

/** El amarillo es siempre relleno, con `ON_BRAND` encima. */
export const BRAND = "#FFC72C";
export const ON_BRAND = "#0F1B2D";

export const FONT = { medium: "Barlow_500Medium", semibold: "Barlow_600SemiBold", bold: "Barlow_700Bold" } as const;

/** Área táctil mínima. */
export const TOUCH = 48;

export function useColors(): Colors {
  return useColorScheme() === "light" ? light : dark;
}

export function useIsDark(): boolean {
  return useColorScheme() !== "light";
}
