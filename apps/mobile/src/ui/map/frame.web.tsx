import { useEffect, useEffectEvent, useImperativeHandle, useRef } from "react";
import type { FrameProps } from "./frame";

/** En el navegador, para probar: la misma página en un iframe. */
export function Frame({ ref, html, onMessage }: FrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const receive = useEffectEvent(onMessage);
  useImperativeHandle(ref, () => ({ post: (text) => frame.current?.contentWindow?.postMessage(text, location.origin) }), []);
  useEffect(() => {
    const listener = (event: MessageEvent<unknown>) => {
      if (event.source === frame.current?.contentWindow && typeof event.data === "string") receive(event.data);
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, []);
  return <iframe ref={frame} srcDoc={html} title="Mapa" style={{ border: 0, width: "100%", height: "100%" }} />;
}
