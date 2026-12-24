import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { BRAND, ON_BRAND } from "./theme";

/** El mismo trazo que assets/brand/marca.svg. */
const MARK = "M516.7 840.1A92 92 0 0 1 355.3 751.9L439.2 598.3L215.9 294.5A92 92 0 0 1 364.1 185.5L536.6 420.2L659.3 195.9A92 92 0 0 1 820.7 284.1ZM485 585a57 57 0 1 0 114 0a57 57 0 1 0 -114 0Z";

/** Dos recorridos que se unen en una parada. Decorativo: el nombre siempre está escrito al lado. */
export function Logo({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.225, backgroundColor: ON_BRAND }} aria-hidden>
      <Svg width={size} height={size} viewBox="0 0 1024 1024"><Path d={MARK} fill={BRAND} /></Svg>
    </View>
  );
}
