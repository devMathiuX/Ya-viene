import { hasApproximateSuburban, hasSpecialSchedule, isSuburban, tripStatus } from "@ya-viene/shared";
import { useEffect, useState } from "react";
import type { Point } from "../lib/geo";
import { buildNetwork, plan, type Journey, type Network } from "../lib/planner";
import { calendarOf, plannerData } from "../lib/static-db";
import type { StaticData } from "./static";

export interface Plan {
  network: Network;
  journeys: Journey[];
  /** Ese día el horario es estimado. */
  estimated: boolean;
}

/** La red armada ocupa memoria: se guarda solo la de los horarios vigentes. */
let cached: { version: string; network: Promise<Network> } | undefined;

function networkOf({ version, db }: StaticData): Promise<Network> {
  if (cached?.version !== version) {
    const network = plannerData(db).then(buildNetwork);
    cached = { version, network };
    // Si falló, el próximo intento la vuelve a armar.
    network.catch(() => (cached = undefined));
  }
  return cached.network;
}

/** Se calcula entero en el teléfono: ni el origen ni el destino se envían. `undefined` mientras calcula. */
export function usePlan(data: StaticData, from: Point, to: Point, departAt: number): { plan: Plan | undefined; failed: boolean } {
  const [result, setResult] = useState<{ key: string; plan?: Plan }>();
  const key = [data.version, from.lng, from.lat, to.lng, to.lat, departAt].join("/");
  useEffect(() => {
    let current = true;
    const calculate = async (): Promise<Plan> => {
      const network = await networkOf(data);
      // En un teléfono lento tarda cerca de un segundo: primero se dibuja la espera.
      await new Promise((resolve) => setTimeout(resolve, 50));
      const calendar = calendarOf(data.db);
      const journeys = current ? plan(network, from, to, departAt, (date, service, start) => tripStatus(calendar, date, service, start) !== "no") : [];
      const suburban = journeys.some(({ legs }) => legs.some((leg) => leg.kind === "ride" && isSuburban(network.variants[leg.variant]!.id)));
      return { network, journeys, estimated: hasSpecialSchedule(calendar, departAt) || (suburban && hasApproximateSuburban(calendar, departAt)) };
    };
    calculate().then((plan) => current && setResult({ key, plan }), () => current && setResult({ key }));
    return () => {
      current = false;
    };
    // `key` resume a todos los demás.
  }, [key]);
  return result?.key === key ? { plan: result.plan, failed: !result.plan } : { plan: undefined, failed: false };
}
