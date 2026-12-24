import { StyleSheet, Text as NativeText, type TextProps } from "react-native";
import { FONT, useColors } from "./theme";

export interface Props extends TextProps {
  kind?: keyof typeof styles;
  muted?: boolean;
}

export function Text({ kind = "body", muted, style, ...rest }: Props) {
  const colors = useColors();
  return <NativeText {...rest} style={[styles[kind], { color: muted ? colors.muted : colors.text }, style]} />;
}

const styles = StyleSheet.create({
  heading: { fontFamily: FONT.bold, fontSize: 22, lineHeight: 28 },
  strong: { fontFamily: FONT.semibold, fontSize: 18, lineHeight: 22 },
  body: { fontFamily: FONT.medium, fontSize: 16, lineHeight: 23 },
  small: { fontFamily: FONT.medium, fontSize: 14, lineHeight: 19 },
});
