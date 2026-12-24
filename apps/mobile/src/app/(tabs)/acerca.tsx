import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { Button, TypeTag } from "../../ui/parts";
import { Screen } from "../../ui/screen";
import { Text } from "../../ui/text";

const SOURCE_URL = "https://ckan.montevideo.gub.uy/dataset/horarios-de-omnibus-urbanos-por-parada-stm";
const OSM_URL = "https://www.openstreetmap.org/copyright";

export default function About() {
  const router = useRouter();
  return (
    <Screen tab title="Acerca de">
      <Section title="No es una app oficial">
        <Text>Ya Viene no tiene relación con la Intendencia de Montevideo ni con el STM. Es gratis, sin anuncios y sin registro.</Text>
      </Section>
      <Section title="Qué ves en cada fila">
        <TypeTag live />
        <Text>Sale de la posición del ómnibus en la calle.</Text>
        <TypeTag live={false} />
        <Text>Es la hora teórica: el ómnibus puede pasar antes o después.</Text>
      </Section>
      <Section title="De dónde salen los datos">
        <Text>De los datos abiertos y la API de Transporte Público de la Intendencia de Montevideo. Los horarios se publican con la Licencia de Datos Abiertos de Uruguay (DAG-UY).</Text>
        <Button quiet label="Ver la fuente" onPress={() => void Linking.openURL(SOURCE_URL)} />
        <Text>El mapa usa datos de © OpenStreetMap y sus colaboradores, con la Licencia Abierta de Bases de Datos (ODbL). El recorte de Montevideo sale de Protomaps.</Text>
        <Button quiet label="Ver la licencia del mapa" onPress={() => void Linking.openURL(OSM_URL)} />
      </Section>
      <Section title="Tu privacidad">
        <Text>Tu ubicación no sale del teléfono y no guardamos quién sos ni qué parada mirás.</Text>
        <Button quiet label="Leer la política" onPress={() => router.push("/privacidad")} />
      </Section>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text kind="heading" accessibilityRole="header">{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ section: { gap: 8, paddingBottom: 20 } });
