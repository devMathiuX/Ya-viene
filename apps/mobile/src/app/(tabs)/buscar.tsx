import { useRouter } from "expo-router";
import { useDeferredValue, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { searchIndexOf, useStaticData, type StaticData } from "../../data/static";
import { search } from "../../lib/search";
import { linesAt } from "../../lib/static-db";
import { FirstDownload } from "../../ui/download";
import { Icon } from "../../ui/icon";
import { LineBadge, styles as shared } from "../../ui/parts";
import { Screen } from "../../ui/screen";
import { StopLink } from "../../ui/stop-link";
import { Text } from "../../ui/text";
import { FONT, ON_BRAND, TOUCH, useColors } from "../../ui/theme";

export default function Search() {
  const colors = useColors();
  const data = useStaticData();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const query = useDeferredValue(text);
  return (
    <Screen tab title="Buscar" sign={
      <View style={[styles.field, { backgroundColor: colors.surface, borderColor: focused ? ON_BRAND : colors.surface }]}>
        <Icon name="search" size={22} color={colors.muted} />
        <TextInput
          value={text} onChangeText={setText} accessibilityLabel="Línea, número de parada o cruce" placeholder="Línea, parada o cruce" placeholderTextColor={colors.muted}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          autoCorrect={false} autoCapitalize="none" returnKeyType="search" style={[styles.input, { color: colors.text }]}
        />
        {text ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Borrar" onPress={() => setText("")} style={styles.clear}>
            <Icon name="close" size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
    }>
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
  field: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 2, borderRadius: 14, paddingLeft: 14, minHeight: 56, marginTop: 12 },
  input: { flex: 1, fontFamily: FONT.semibold, fontSize: 18, minHeight: 52, paddingRight: 14, outlineStyle: "solid", outlineWidth: 0 },
  clear: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  lines: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  line: { minHeight: TOUCH, justifyContent: "center" },
});
