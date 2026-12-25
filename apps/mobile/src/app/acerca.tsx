import Constants from "expo-constants";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { FEATURES } from "../lib/format";
import { Icon } from "../ui/icon";
import { Logo } from "../ui/logo";
import { Card, Divider, Features, TypeTag, styles as shared } from "../ui/parts";
import { Screen } from "../ui/screen";
import { Text } from "../ui/text";
import { useColors } from "../ui/theme";

const SOURCE_URL = "https://ckan.montevideo.gub.uy/dataset/horarios-de-omnibus-urbanos-por-parada-stm";
const SUBURBAN_URL = "https://catalogodatos.gub.uy/dataset/ministerio-de-transporte-y-obras-publicas-horarios-de-omnibus-en-lineas-interdepartamentales";
const OSM_URL = "https://www.openstreetmap.org/copyright";

export default function About() {
  const router = useRouter();
  return (
    <Screen title="Acerca de">
      <Card>
        <View style={styles.intro}>
          <Logo size={64} />
          <View style={shared.grow}>
            <Text kind="heading">Ya Viene</Text>
            <Text kind="small" muted>{`Versión ${Constants.expoConfig?.version ?? ""}`}</Text>
          </View>
        </View>
        <Divider />
        <View style={styles.block}>
          <Text kind="strong" accessibilityRole="header">No es una app oficial</Text>
          <Text>No tiene relación con la Intendencia de Montevideo ni con el STM, ni con el Ministerio de Transporte. Es gratis, sin anuncios y sin registro.</Text>
        </View>
      </Card>
      <Section title="Qué ves en cada fila">
        <View style={styles.block}>
          <TypeTag live />
          <Text>Sale de la posición del ómnibus en la calle.</Text>
        </View>
        <Divider />
        <View style={styles.block}>
          <TypeTag live={false} />
          <Text>Es la hora teórica: el ómnibus puede pasar antes o después. Las líneas suburbanas, que van a Canelones y San José, siempre se ven así, porque no informan dónde está cada ómnibus. En la mayoría de sus paradas, además, la hora es una estimación nuestra.</Text>
        </View>
        <Divider />
        <View style={styles.block}>
          <Features named features={FEATURES} />
          <Text>Es lo que la Intendencia informa del ómnibus que viene, solo si está en vivo. Si falta un ícono, puede que no lo tenga o que no esté informado.</Text>
        </View>
      </Section>
      <Section title="De dónde salen los datos">
        <View style={styles.block}>
          <Text>De la Intendencia de Montevideo: la API de Transporte Público y el conjunto de datos «Horarios de ómnibus urbanos, por parada», con la Licencia de Datos Abiertos – Uruguay.</Text>
          <Text>Del Ministerio de Transporte y Obras Públicas: los conjuntos «Horarios de ómnibus en líneas interdepartamentales» y «Recorridos ómnibus suburbanos», con la Licencia de DAG de Uruguay.</Text>
          <Text>No los mostramos tal cual: los combinamos y calculamos con ellos los minutos que faltan.</Text>
        </View>
        <Divider />
        <LinkRow label="Ver los datos de Montevideo" onPress={() => void Linking.openURL(SOURCE_URL)} />
        <Divider />
        <LinkRow label="Ver los datos suburbanos" onPress={() => void Linking.openURL(SUBURBAN_URL)} />
        <Divider />
        <View style={styles.block}>
          <Text>Las direcciones y los cruces son de la Intendencia de Montevideo y, fuera de Montevideo, de la Infraestructura de Datos Espaciales (IDEuy). Los modificamos.</Text>
          <Text>El mapa y los lugares conocidos usan datos de © OpenStreetMap y sus colaboradores, con la Licencia Abierta de Bases de Datos (ODbL). El recorte de la zona sale de Protomaps.</Text>
        </View>
        <Divider />
        <LinkRow label="Ver la licencia del mapa" onPress={() => void Linking.openURL(OSM_URL)} />
      </Section>
      <Section title="Tu privacidad">
        <View style={styles.block}>
          <Text>Tu ubicación no sale del teléfono y no guardamos quién sos ni qué parada mirás.</Text>
        </View>
        <Divider />
        <LinkRow label="Leer la política de privacidad" onPress={() => router.push("/privacidad")} />
      </Section>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <Text kind="heading" accessibilityRole="header" style={styles.title}>{title}</Text>
      <Card>{children}</Card>
    </>
  );
}

function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [styles.link, pressed && shared.pressed]}>
      <Text kind="strong" style={shared.grow}>{label}</Text>
      <Icon name="next" size={20} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  intro: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 16, paddingHorizontal: 4 },
  title: { marginTop: 12 },
  block: { gap: 4, paddingVertical: 14, paddingHorizontal: 4 },
  link: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 56, paddingVertical: 10, paddingHorizontal: 4 },
});
