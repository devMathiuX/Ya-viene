import { useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useNow } from "../data/arrivals";
import { useLocation } from "../data/location";
import { usePlaces } from "../data/places";
import { usePlan } from "../data/planner";
import { useStaticData, type StaticData } from "../data/static";
import { rememberTrip } from "../data/trips";
import { formatTime } from "../lib/format";
import type { Point } from "../lib/geo";
import { parsePlace, planHref, type Place } from "../lib/place";
import { savedAt } from "../lib/places";
import { badgesOf } from "../lib/planner";
import { FirstDownload } from "../ui/download";
import { Icon, type IconName } from "../ui/icon";
import { JourneyCard } from "../ui/journey-card";
import { Button, Card, Chip, Notice, styles as shared } from "../ui/parts";
import { Screen } from "../ui/screen";
import { LoadingRows, StateMessage } from "../ui/state";
import { Text } from "../ui/text";
import { BRAND, ON_BRAND, TOUCH, useColors } from "../ui/theme";

const MINUTE_MS = 60_000;
/** Pasado este rato, la primera opción ya puede haber salido. */
const OLD_MS = 4 * MINUTE_MS;
const DELAYS: [minutes: number, label: string][] = [[0, "Salir ahora"], [15, "En 15 min"], [30, "En 30 min"], [60, "En 1 hora"], [120, "En 2 horas"]];

/** Las formas de llegar a un lugar en ómnibus. */
export default function Trip() {
  const params = useLocalSearchParams<{ to?: string; from?: string }>();
  const router = useRouter();
  const data = useStaticData();
  const to = parsePlace(params.to);
  const from = parsePlace(params.from);
  const places = usePlaces();
  const nameOf = (place: Place) => savedAt(places, place)?.label ?? place.name;
  if (!to) {
    return (
      <Screen title="Cómo llegar">
        <Card><StateMessage icon="search" title="¿A dónde vas?" action={<Button label="Buscar un lugar" onPress={() => router.replace("/destino")} />} /></Card>
      </Screen>
    );
  }
  const text = (place: Place) => JSON.stringify(place);
  return (
    <Screen sign={
      <Ends
        from={from ? nameOf(from) : "Mi ubicación"} to={nameOf(to)}
        onFrom={() => router.push({ pathname: "/destino", params: { to: text(to) } })}
        onTo={() => router.push({ pathname: "/destino", params: from ? { from: text(from) } : {} })}
        onSwap={from ? () => router.dismissTo(planHref(from, to)) : undefined}
      />
    }>
      {!data ? <FirstDownload /> : from ? <Options key={`${params.from}/${params.to}`} data={data} point={from} from={from} to={to} name={nameOf(to)} />
        : <FromHere key={params.to} data={data} to={to} name={nameOf(to)} onChoose={() => router.push({ pathname: "/destino", params: { to: text(to) } })} />}
    </Screen>
  );
}

/** Origen y destino, dentro del cartel. Tocar uno lo cambia. */
function Ends({ from, to, onFrom, onTo, onSwap }: { from: string; to: string; onFrom: () => void; onTo: () => void; onSwap?: () => void }) {
  const colors = useColors();
  const row = (icon: IconName, label: string, name: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${name}. Cambiar`} onPress={onPress} style={({ pressed }) => [styles.end, pressed && shared.pressed]}>
      <Icon name={icon} size={20} color={colors.muted} />
      <Text kind="strong" numberOfLines={1} style={shared.grow}>{name}</Text>
    </Pressable>
  );
  return (
    <View style={styles.ends}>
      <View style={[styles.box, { backgroundColor: colors.surface }]}>
        {row("locate", "Desde", from, onFrom)}
        <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 46 }} />
        {row("flag", "Hasta", to, onTo)}
      </View>
      {onSwap ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Invertir origen y destino" onPress={onSwap} style={({ pressed }) => [styles.swap, pressed && shared.pressed]}>
          <Icon name="swap" size={26} color={ON_BRAND} />
        </Pressable>
      ) : null}
    </View>
  );
}

function FromHere({ data, to, name, onChoose }: { data: StaticData; to: Place; name: string; onChoose: () => void }) {
  const { status, point, request } = useLocation();
  // El lugar donde se empezó: si la persona se mueve unos metros, la lista no cambia mientras la lee.
  const [start, setStart] = useState<Point>();
  if (point && !start) setStart(point);
  if (start) return <Options data={data} point={start} to={to} name={name} onRestart={() => setStart(point)} />;
  if (status === "checking") return <Card><LoadingRows count={3} label="Buscando tu ubicación" /></Card>;
  const choose = <Button quiet label="Elegir desde dónde salgo" onPress={onChoose} />;
  const actions = (main: ReactNode) => <View style={styles.actions}>{main}{choose}</View>;
  return (
    <Card>
      {status === "blocked" ? (
        <StateMessage icon="lock" route="cut" title="La ubicación está bloqueada" action={actions(<Button label="Abrir ajustes" onPress={() => void Linking.openSettings()} />)}>
          Podés permitirla desde los ajustes, o escribir desde dónde salís.
        </StateMessage>
      ) : status === "off" || status === "ready" ? (
        <StateMessage icon="pin" route="cut" title="No encontramos tu ubicación" action={actions(<Button label="Reintentar" onPress={() => void request()} />)}>
          Fijate si está prendida, o escribí desde dónde salís.
        </StateMessage>
      ) : (
        <StateMessage icon="pin" title="¿Desde dónde salís?" action={actions(<Button label="Usar mi ubicación" onPress={() => void request()} />)}>
          Tu ubicación no sale del teléfono: el viaje se calcula acá.
        </StateMessage>
      )}
    </Card>
  );
}

function Options({ data, point, from, to, name, onRestart }: { data: StaticData; point: Point; from?: Place; to: Place; name: string; onRestart?: () => void }) {
  const now = useNow();
  const [askedAt, setAskedAt] = useState(now);
  const [delay, setDelay] = useState(0);
  const [open, setOpen] = useState<number>();
  const departAt = askedAt + delay * MINUTE_MS;
  const { plan, failed } = usePlan(data, point, to, departAt);
  const old = now - askedAt > OLD_MS;
  const restart = (minutes: number) => {
    setOpen(undefined);
    setDelay(minutes);
    setAskedAt(Date.now());
    onRestart?.();
  };
  const badges = plan ? badgesOf(plan.journeys) : [];
  const walkOnly = plan && plan.journeys.length > 0 && plan.journeys.every(({ rides }) => rides === 0);
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.chips}>
        {DELAYS.map(([minutes, label]) => <Chip key={minutes} label={label} selected={minutes === delay} onPress={() => restart(minutes)} />)}
      </ScrollView>
      {old && plan ? <Button quiet label="Actualizar opciones" onPress={() => restart(delay)} /> : null}
      {failed ? (
        <Card>
          <StateMessage icon="alert" route="cut" title="No pudimos calcular el viaje" action={<Button label="Reintentar" onPress={() => restart(delay)} />} />
        </Card>
      ) : !plan ? <Card><LoadingRows count={3} label="Buscando cómo llegar" /></Card> : plan.journeys.length === 0 ? (
        <Card>
          <StateMessage icon="sleep" route="cut" title="No encontramos cómo llegar en ómnibus">
            {`Saliendo a las ${formatTime(departAt)} no hay combinaciones de hasta tres ómnibus en las próximas horas. Probá con otra hora o con un lugar cercano.`}
          </StateMessage>
        </Card>
      ) : (
        <>
          {plan.estimated ? <Notice icon="info">Hoy el horario puede variar. Fijate cuándo viene el ómnibus antes de salir.</Notice> : null}
          {walkOnly ? <Text muted>Es cerca: ningún ómnibus te conviene más que ir caminando.</Text> : null}
          {plan.journeys.map((journey, i) => (
            <JourneyCard
              key={i} network={plan.network} journey={journey} badges={badges[i]!} destination={name} open={open === i}
              onToggle={() => {
                setOpen(open === i ? undefined : i);
                if (open !== i) rememberTrip(to, from);
              }}
            />
          ))}
          <Text kind="small" muted>Calculado con los horarios teóricos. En los pasos, «Ver cuándo viene» muestra el ómnibus en vivo.</Text>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  ends: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  box: { flex: 1, borderRadius: 14 },
  end: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingHorizontal: 14 },
  swap: { width: TOUCH, height: TOUCH, marginRight: -8, alignItems: "center", justifyContent: "center", backgroundColor: BRAND },
  actions: { gap: 10 },
  strip: { marginHorizontal: -16, flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: 16 },
});
