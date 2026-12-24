import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { Button, Card } from "../../ui/parts";
import { Screen } from "../../ui/screen";
import { Text } from "../../ui/text";

const SOURCE_URL = "https://ckan.montevideo.gub.uy/dataset/horarios-de-omnibus-urbanos-por-parada-stm";

export default function About() {
  const router = useRouter();
  return (
    <Screen top>
      <Text kind="title" accessibilityRole="header">Acerca de</Text>
      <Section title="No es una app oficial">
        <Text>Ya Viene no tiene relación con la Intendencia de Montevideo ni con el STM. Es gratis, sin anuncios y sin registro.</Text>
      </Section>
      <Section title="Qué ves en cada fila">
        <Text>«En vivo» sale de la posición del ómnibus en la calle. «Horario» es la hora teórica: el ómnibus puede pasar antes o después.</Text>
      </Section>
      <Section title="De dónde salen los datos">
        <Text>De los datos abiertos y la API de Transporte Público de la Intendencia de Montevideo. Los horarios se publican con la Licencia de Datos Abiertos de Uruguay (DAG-UY).</Text>
        <Button label="Ver la fuente" onPress={() => void Linking.openURL(SOURCE_URL)} />
      </Section>
      <Section title="Tu privacidad">
        <Text>Tu ubicación no sale del teléfono y no guardamos quién sos ni qué parada mirás.</Text>
        <Button label="Leer la política" onPress={() => router.push("/privacidad")} />
      </Section>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <View style={styles.box}>
        <Text kind="heading" accessibilityRole="header">{title}</Text>
        {children}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ box: { gap: 10, paddingVertical: 16 } });
