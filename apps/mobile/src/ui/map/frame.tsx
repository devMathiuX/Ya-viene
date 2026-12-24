import type { Ref } from "react";
import { useImperativeHandle, useRef } from "react";
import { StyleSheet } from "react-native";
import { WebView } from "react-native-webview";

export interface FrameHandle {
  post(text: string): void;
}

export interface FrameProps {
  ref: Ref<FrameHandle>;
  html: string;
  onMessage: (text: string) => void;
  /** El sistema cerró la página para liberar memoria: hay que abrirla de nuevo. */
  onLost: () => void;
}

/** Un origen propio y seguro: sin él, la página no puede crear el proceso que dibuja. No existe ni se consulta. */
const ORIGIN = "https://localhost/";

export function Frame({ ref, html, onMessage, onLost }: FrameProps) {
  const view = useRef<WebView<object>>(null);
  useImperativeHandle(ref, () => ({ post: (text) => view.current?.postMessage(text) }), []);
  return (
    <WebView<object>
      ref={view} source={{ html, baseUrl: ORIGIN }} originWhitelist={["*"]} style={styles.fill}
      onMessage={({ nativeEvent }) => onMessage(nativeEvent.data)} onContentProcessDidTerminate={onLost} onRenderProcessGone={onLost}
      onShouldStartLoadWithRequest={({ url }) => url === ORIGIN || url.startsWith("about:")}
      scrollEnabled={false} bounces={false} overScrollMode="never" setBuiltInZoomControls={false} textZoom={100}
      showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}
      automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never" webviewDebuggingEnabled={__DEV__}
    />
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: "transparent" } });
