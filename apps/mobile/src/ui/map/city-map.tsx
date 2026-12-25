import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { mapPage, readMap } from "../../data/map-file";
import type { FromPage, LngLatPair, MapState, Padding, ToPage } from "../../lib/map-messages";
import { Button } from "../parts";
import { Text } from "../text";
import { useColors } from "../theme";
import { Frame, type FrameHandle } from "./frame";

/** Qué encuadrar. Con otra `key` el mapa se mueve; con la misma queda donde lo dejó la persona. */
export interface Camera {
  key: string;
  points: LngLatPair[];
  zoom?: number;
}

interface Props {
  state: MapState;
  camera: Camera | undefined;
  padding: Padding;
  onPress: (target: { stopId?: string; busId?: string }) => void;
}

export function CityMap({ state, camera, padding, onPress }: Props) {
  const colors = useColors();
  const frame = useRef<FrameHandle>(null);
  const [html, setHtml] = useState<string>();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Cambia para volver a crear la página. */
  const [attempt, setAttempt] = useState(0);
  /** Lo último que recibió la página. */
  const sent = useRef<Partial<MapState>>({});

  useEffect(() => {
    let current = true;
    mapPage().then((text) => current && setHtml(text), () => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [attempt]);

  const post = (message: ToPage) => frame.current?.post(JSON.stringify(message));

  useEffect(() => {
    if (!ready) return;
    const changed = Object.fromEntries(Object.entries(state).filter(([key, value]) => sent.current[key as keyof MapState] !== value));
    if (Object.keys(changed).length === 0) return;
    sent.current = state;
    post({ type: "state", state: changed });
  }, [ready, state]);

  const show = useEffectEvent(() => {
    if (camera) post({ type: "show", points: camera.points, padding, ...(camera.zoom ? { zoom: camera.zoom } : {}) });
  });
  useEffect(() => {
    if (ready) show();
  }, [ready, camera?.key]);

  const restart = () => {
    sent.current = {};
    setReady(false);
    setFailed(false);
    setAttempt((count) => count + 1);
  };

  const receive = (text: string) => {
    const message = JSON.parse(text) as FromPage;
    if (message.type === "ready") setReady(true);
    else if (message.type === "press") onPress(message);
    else if (message.type === "read") {
      const { request, offset, length } = message;
      readMap(offset, length).then((bytes) => post({ type: "bytes", request, data: toBase64(bytes) }), () => {
        // Sin el archivo no hay calles: un fondo vacío parecería un mapa roto sin explicación.
        post({ type: "bytes", request, data: null });
        setFailed(true);
      });
    } else {
      console.warn(`Mapa: ${message.reason}`);
      // Con el mapa ya dibujado, un error suelto no tapa el resto.
      if (!ready) setFailed(true);
    }
  };

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]} accessibilityLabel="Mapa de Montevideo y Canelones">
      {html && !failed ? <Frame key={attempt} ref={frame} html={html} onMessage={receive} onLost={restart} /> : null}
      {failed ? (
        <View style={styles.over}>
          <Text kind="strong">No se pudo abrir el mapa</Text>
          <Text muted style={styles.center}>El resto de la app sigue funcionando.</Text>
          <Button quiet label="Reintentar" onPress={restart} />
        </View>
      ) : !ready ? <View style={styles.over} pointerEvents="none"><ActivityIndicator color={colors.text} accessibilityLabel="Cargando el mapa" /></View> : null}
    </View>
  );
}

const CHUNK = 8_192;

function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += CHUNK) text += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(text);
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  over: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 10, padding: 32 },
  center: { textAlign: "center" },
});
