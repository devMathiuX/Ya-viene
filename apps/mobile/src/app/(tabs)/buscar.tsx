import { useRouter } from "expo-router";
import { useDeferredValue, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { searchIndexOf, useStaticData, type StaticData } from "../../data/static";
import { search } from "../../lib/search";
import { linesAt } from "../../lib/static-db";
import { FirstDownload } from "../../ui/download";
import { LineBadge, styles as shared } from "../../ui/parts";
import { Screen } from "../../ui/screen";
import { SearchField } from "../../ui/search-field";
import { StopLink } from "../../ui/stop-link";
import { Text } from "../../ui/text";
import { TOUCH } from "../../ui/theme";

export default function Search() {
  const data = useStaticData();
  const [text, setText] = useState("");
  const query = useDeferredValue(text);
  return (
    <Screen tab title="Buscar" sign={<SearchField value={text} onChange={setText} label="Línea, número de parada o cruce" placeholder="Línea, parada o cruce" />}>
      {!data ? <FirstDownload /> : query.trim() ? <Results data={data} query={query} />
        : <Text muted>Probá con «103», «3991» o «rivera y soca». Funciona sin conexión.</Text>}
    </Screen>
  );
}

function Results({ data, query }: { data: StaticData; query: string }) {
  const router = useRouter();
  const { lines, stops } = search(searchIndexOf(data), query);
  if (lines.length + stops.length === 0) return <Text muted>No encontramos «{query.trim()}». Revisá cómo está escrito o probá con una sola calle.</Text>;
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
            {stops.map((stop) => <StopLink key={stop.id} id={stop.id} name={stop.name} detail={`Parada ${stop.id} · ${linesAt(data.db, stop.id).join(", ")}`} />)}
          </View>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  lines: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  line: { minHeight: TOUCH, justifyContent: "center" },
});
