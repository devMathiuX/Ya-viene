import { useRouter } from "expo-router";
import { useDeferredValue, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { searchIndexOf, useStaticData, type StaticData } from "../../data/static";
import { stopLabel } from "../../lib/format";
import { search } from "../../lib/search";
import { linesAt } from "../../lib/static-db";
import { FirstDownload } from "../../ui/download";
import { Icon, type IconName } from "../../ui/icon";
import { Card, Divider, LineBadge, styles as shared } from "../../ui/parts";
import { Screen } from "../../ui/screen";
import { SearchField } from "../../ui/search-field";
import { StateMessage } from "../../ui/state";
import { StopLink } from "../../ui/stop-link";
import { Text } from "../../ui/text";
import { TOUCH, useColors } from "../../ui/theme";

export default function Search() {
  const data = useStaticData();
  const [text, setText] = useState("");
  const query = useDeferredValue(text);
  return (
    <Screen tab title="Buscar" sign={<SearchField value={text} onChange={setText} label="Línea, número de parada o cruce" placeholder="Línea, parada o cruce" />}>
      {!data ? <FirstDownload /> : query.trim() ? <Results data={data} query={query} />
        : <Examples onPick={setText} />}
    </Screen>
  );
}

const EXAMPLES: { icon: IconName; title: string; text: string }[] = [
  { icon: "bus", title: "Por línea", text: "103" },
  { icon: "pin", title: "Por número de parada", text: "3991" },
  { icon: "cross", title: "Por cruce de calles", text: "Rivera y Soca" },
];

/** Las tres formas de buscar. Tocar una la prueba. */
function Examples({ onPick }: { onPick: (text: string) => void }) {
  const colors = useColors();
  return (
    <>
      <Card>
        {EXAMPLES.map(({ icon, title, text }, i) => (
          <View key={text}>
            {i > 0 ? <Divider /> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={`${title}. Probar con ${text}`} onPress={() => onPick(text)} style={({ pressed }) => [styles.example, pressed && shared.pressed]}>
              <Icon name={icon} color={colors.muted} />
              <View style={shared.grow}>
                <Text kind="strong">{title}</Text>
                <Text kind="small" muted>{`Por ejemplo, «${text}»`}</Text>
              </View>
              <Icon name="next" size={20} color={colors.muted} />
            </Pressable>
          </View>
        ))}
      </Card>
      <Text kind="small" muted>La búsqueda funciona sin conexión.</Text>
    </>
  );
}

function Results({ data, query }: { data: StaticData; query: string }) {
  const router = useRouter();
  const { lines, stops } = search(searchIndexOf(data), query);
  if (lines.length + stops.length === 0) {
    return <Card><StateMessage icon="search" route="cut" title={`No encontramos «${query.trim()}»`}>Revisá cómo está escrito o probá con una sola calle.</StateMessage></Card>;
  }
  return (
    <>
      {lines.length > 0 ? (
        <>
          <Text kind="heading" accessibilityRole="header">Líneas</Text>
          <View style={styles.lines}>
            {lines.map((line) => (
              <Pressable
                key={line} accessibilityRole="link" accessibilityLabel={`Línea ${line}`} style={({ pressed }) => [styles.line, pressed && shared.pressed]}
                onPress={() => router.push({ pathname: "/line/[line]", params: { line } })}
              >
                <LineBadge line={line} />
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      {stops.length > 0 ? (
        <>
          <Text kind="heading" accessibilityRole="header">Paradas</Text>
          <View>
            {stops.map((stop) => <StopLink key={stop.id} id={stop.id} name={stop.name} detail={`${stopLabel(stop.id)} · ${linesAt(data.db, stop.id).join(", ")}`} />)}
          </View>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  lines: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  example: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 68, paddingVertical: 10, paddingHorizontal: 4 },
  line: { minHeight: TOUCH, justifyContent: "center" },
});
