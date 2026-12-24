import Svg, { Path } from "react-native-svg";

const PATHS = {
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20",
  map: "M9 4 3 6.5V20l6-2.500 6 2.500 6-2.500V4l-6 2.500zM9 4v13.500M15 6.500V20",
  locate: "M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 2v4M12 18v4M2 12h4M18 12h4",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 7.5v.5",
  star: "m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.8l-5.3 2.9 1.1-5.9L3.500 9.700l5.900-.8z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2",
  live: "M12 13.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM8.100 15.900a5.500 5.500 0 0 1 0-7.800M15.900 8.100a5.500 5.500 0 0 1 0 7.800M5.300 18.700a9.500 9.500 0 0 1 0-13.400M18.700 5.300a9.500 9.500 0 0 1 0 13.400",
  close: "M6 6l12 12M18 6 6 18",
  next: "m9 5 7 7-7 7",
  offline: "M3 3l18 18M8.500 16.500a5 5 0 0 1 7 0M5 12.900a10 10 0 0 1 4.500-2.500M14.500 10.400a10 10 0 0 1 4.500 2.500M2 9a15 15 0 0 1 4.500-3M10.500 5.100A15 15 0 0 1 22 9M12 20v.1",
  sleep: "M20 14.500A8.500 8.500 0 1 1 9.500 4 7 7 0 0 0 20 14.500z",
  download: "M12 4v11M7 10.500l5 5 5-5M5 20h14",
  pin: "M12 21s7-6.100 7-11.500a7 7 0 1 0-14 0C5 14.900 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  cross: "M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6",
  bus: "M5 17V6.500C5 4.500 8 4 12 4s7 .5 7 2.500V17zM5 12h14M7.500 17v2.500M16.500 17v2.500M8 14.500h.1M16 14.500h.1",
  electric: "M13 2.500 5 13.500h6l-1 8 8-11h-6z",
  air: "M12 2.500v19M3.800 7.250l16.400 9.500M20.200 7.250l-16.400 9.500M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500",
  lowFloor: "M3 18V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v13zM12.500 18V7.500h5V18M6.500 7.500h2.500v3.500H6.500zM2 21.500h20",
  lift: "M10 3.500h.1M10 7.500v7.500h6.500l2.500 5.500M10 11h5M7 11.300a5.500 5.500 0 1 0 7.700 7.200",
  alert: "M12 4 2.500 20h19zM12 10v4.500M12 17v.3",
} as const;

export type IconName = keyof typeof PATHS;

/** Decorativo: el texto o la etiqueta del botón dice lo mismo. */
export function Icon({ name, size = 24, color, fill = "none" }: { name: IconName; size?: number; color: string; fill?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Path d={PATHS[name]} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill={fill} />
    </Svg>
  );
}
