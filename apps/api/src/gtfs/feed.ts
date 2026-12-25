import type { LngLat } from "../arrivals/path.ts";
import { parseGtfsTime, ServiceCalendar, type WeeklyService } from "./calendar.ts";
import { records } from "./csv.ts";
import { ZipReader } from "./zip.ts";

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export interface Trip {
  id: string;
  service: string;
  shape: string;
  route: string;
  /** Destino que muestra el ómnibus; vacío si el GTFS no lo trae. */
  headsign: string;
}

export interface StopTime {
  sequence: number;
  stop: string;
  arrival: number;
  departure: number;
}

/** Lectura del GTFS. Lo pesado (`shapes`, `stop_times`) se lee solo para lo que se pide. */
export class Feed {
  readonly calendar: ServiceCalendar;
  readonly files: string[];
  readonly hasCalendarDates: boolean;
  readonly validity: { start: string; end: string };
  readonly routes = new Map<string, string>();
  /** Nombre largo de cada ruta. */
  readonly routeNames = new Map<string, string>();
  readonly stops = new Map<string, { name: string; description: string; point: LngLat }>();
  readonly trips = new Map<string, Trip>();
  readonly #zip: ZipReader;

  constructor(data: Buffer) {
    this.#zip = new ZipReader(data);
    this.files = this.#zip.names().sort();

    const weekly = new Map<string, WeeklyService>();
    for (const get of records(this.#zip.text("calendar.txt") ?? "")) {
      weekly.set(get("service_id"), {
        days: WEEKDAYS.map((day) => get(day) === "1"),
        start: get("start_date"),
        end: get("end_date"),
      });
    }
    const exceptions = new Map<string, Map<string, 1 | 2>>();
    const dates = this.#zip.text("calendar_dates.txt");
    this.hasCalendarDates = dates !== undefined;
    for (const get of records(dates ?? "")) {
      const service = get("service_id");
      const byDate = exceptions.get(service) ?? new Map<string, 1 | 2>();
      byDate.set(get("date"), get("exception_type") === "1" ? 1 : 2);
      exceptions.set(service, byDate);
    }
    this.calendar = new ServiceCalendar(weekly, exceptions);
    this.validity = {
      start: [...weekly.values()].map((w) => w.start).sort()[0] ?? "",
      end: [...weekly.values()].map((w) => w.end).sort().at(-1) ?? "",
    };

    for (const get of records(this.#required("routes.txt"))) {
      this.routes.set(get("route_id"), get("route_short_name") || get("route_long_name"));
      this.routeNames.set(get("route_id"), get("route_long_name"));
    }
    for (const get of records(this.#required("stops.txt"))) {
      this.stops.set(get("stop_id"), { name: get("stop_name"), description: get("stop_desc"), point: [Number(get("stop_lon")), Number(get("stop_lat"))] });
    }
    for (const get of records(this.#required("trips.txt"))) {
      const id = get("trip_id");
      this.trips.set(id, { id, service: get("service_id"), shape: get("shape_id"), route: get("route_id"), headsign: get("trip_headsign") });
    }
  }

  shapeIds(): Set<string> {
    return new Set([...this.trips.values()].map((trip) => trip.shape).filter(Boolean));
  }

  /** Línea de cada recorrido. */
  lineByShape(): Map<string, string> {
    return new Map([...this.trips.values()].map((trip) => [trip.shape, this.routes.get(trip.route) ?? ""]));
  }

  shapes(wanted: Set<string>): Map<string, LngLat[]> {
    const points = new Map<string, { sequence: number; point: LngLat }[]>();
    for (const get of records(this.#required("shapes.txt"))) {
      const id = get("shape_id");
      if (!wanted.has(id)) continue;
      const list = points.get(id) ?? [];
      list.push({ sequence: Number(get("shape_pt_sequence")), point: [Number(get("shape_pt_lon")), Number(get("shape_pt_lat"))] });
      points.set(id, list);
    }
    return new Map([...points].map(([id, list]) => [id, list.sort((a, b) => a.sequence - b.sequence).map((p) => p.point)]));
  }

  stopTimes(wanted: Set<string>): Map<string, StopTime[]> {
    const times = new Map<string, StopTime[]>();
    for (const get of records(this.#required("stop_times.txt"))) {
      const trip = get("trip_id");
      if (!wanted.has(trip)) continue;
      const list = times.get(trip) ?? [];
      const arrival = parseGtfsTime(get("arrival_time") || get("departure_time"));
      const departure = parseGtfsTime(get("departure_time") || get("arrival_time"));
      list.push({ sequence: Number(get("stop_sequence")), stop: get("stop_id"), arrival, departure });
      times.set(trip, list);
    }
    for (const list of times.values()) list.sort((a, b) => a.sequence - b.sequence);
    return times;
  }

  #required(name: string): string {
    const text = this.#zip.text(name);
    if (text === undefined) throw new Error(`El GTFS no tiene ${name}`);
    return text;
  }
}
