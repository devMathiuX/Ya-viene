# Fase 1: backend

Actualizado el 24/12/2026.

## Resultado

| Prueba | Resultado |
|---|---|
| 1.000 usuarios simulados, 90 s, una parada cada uno y actualización cada 15 s | 5.999 pedidos, todos con respuesta 200 |
| Llamadas externas durante esa prueba | Máximo de 8 en 60 s. Con 1 usuario, 7. El límite es 10 |
| Una hora de recolección con reloj virtual, incluida la renovación del token | Nunca más de 10 por minuto |
| `/arrivals` en el servidor, percentil 95 | 1 ms en la máquina de prueba. El objetivo es 150 ms |

### Con la API real

El 24/12/2026, de 4:09 a 4:14, el backend consultó la API real: ninguna falla, entre 2 y 7 llamadas por minuto y entre 47 y 61 ómnibus activos. Alrededor del 80 % coincidió con un viaje del horario; el resto se debe, al menos en parte, al horario especial de ese día. Fueron solo 5 minutos de madrugada, así que falta probarlo en hora pico.

`upcomingbuses` respondió vacío para 3 de 5 ómnibus que venían en camino. Por eso la calibración junta pocas muestras.

La prueba de carga usa los horarios reales y **ómnibus simulados**: mide el consumo y la velocidad, no la precisión. La precisión se mide en la fase 0: ver `docs/fase-0.md`.

## API

| Ruta | Respuesta |
|---|---|
| `GET /v1/stops/{id}/arrivals` | Próximos arribos, hasta 3 por línea y destino en 3 horas. `type` es `live` o `scheduled` |
| `GET /v1/lines/{line}/vehicles` | Posiciones vigentes de una línea |
| `GET /v1/static/version` | Versión, tamaño y ruta del paquete de paradas, recorridos y horarios (unos 540 KB comprimido) |
| `GET /health` | Antigüedad de los datos, llamadas del último minuto, diferencia con la Intendencia y latencia |

Los ómnibus en vivo llevan `features` cuando `/buses` informa algo: `electric` (`emissions` «Cero emisiones»), `air` (`thermalConfort` «Aire Acondicionado»), `low_floor` y `lift` (`access` «PISO BAJO» y «PLATAFORMA ELEVADORA»). «Sin datos», «COMÚN» y «Bajas emisiones» no agregan nada: sin dato no se afirma que falte. No gasta llamadas extra.

Los tipos están en `packages/shared`, junto con el cálculo de horarios teóricos, para que la app haga la misma cuenta sin conexión.

## Decisiones

- **Los horarios salen de los datos abiertos, no del GTFS.** La Intendencia publica [los horarios por parada](https://ckan.montevideo.gub.uy/dataset/horarios-de-omnibus-urbanos-por-parada-stm) sin registro y los actualiza a diario. Comparé las salidas de cuatro fechas (21, 22, 26 y 27/12) con el GTFS oficial: entre las 5 y las 24 coinciden todas, con hasta 2 minutos de diferencia, en los recorridos que están en las dos fuentes. Las diferencias aparecen en la madrugada del sábado, el domingo y el lunes. Ahí el GTFS asigna el horario al día calendario, y la documentación de la Intendencia dice que antes de las 4 rige el del día anterior. Además, el calendario del GTFS vence el 31/12/2026.
- El GTFS queda como respaldo: se usa si los datos abiertos fallan y lo guardado tiene más de 3 días.
- **La antigüedad de una posición se cuenta desde su último cambio.** El `timestamp` de la API es la hora de la respuesta (medido en la fase 0). Efecto: un ómnibus detenido más de 90 s pasa a horario teórico hasta que se mueve. En la medición nocturna de la fase 0 eso fue raro: 10 de 5.852 veces.
- **Feriados y vísperas** (1/1, 1/5, 18/7, 25/8, 24/12, 25/12 y 31/12, desde las 4 hasta las 4 del día siguiente). Los datos abiertos no traen su horario, pero la Intendencia lo muestra en [su consulta de horarios](https://montevideo.gub.uy/app/stm/horarios/), línea por línea. De ahí se toman la salida, la llegada y los extremos de cada viaje (`static/special-days.ts`). El recorrido y las pasadas por parada salen del viaje común más parecido entre los mismos extremos. Probado prediciendo los sábados sin mirarlos: reconoció el 99 % de los viajes, acertó el recorrido en el 97 % de los comparables, y el 99 % de las pasadas quedó a 4 minutos o menos.
- **Mientras ese horario no está publicado** se muestra lo más parecido, con `notice: "special_schedule"` para avisar que puede variar: el 31/12, el del 24/12 o el del día de la semana; los demás, el de domingo. El 1/1 y el 1/5 no se muestra ninguno, porque casi no hay servicio.
- El recolector no corre en Uruguay por separado: la fase 0 no encontró bloqueo desde la nube.
- El límite por IP es de 300 pedidos por minuto, porque los celulares de un mismo operador comparten IP. Las IP no se guardan: el limitador usa un resumen con clave aleatoria, en memoria.

## En Cloudflare

El servidor publicado es `apps/api/src/cloudflare`: el mismo recolector, el mismo cálculo y las mismas respuestas, dentro de un Durable Object. Hay una sola instancia, y el limitador guarda sus llamadas, así que reiniciarlo no supera el límite.

Probado el 24/12/2026 con `wrangler dev` y ómnibus simulados: 1.000 usuarios durante 50 s, 3.337 pedidos, todos con respuesta 200, y 7 llamadas externas por minuto como máximo. Con 1.222 ómnibus la memoria usada fue de 33 MB, con picos de 56; el tope es 128. Desde ese día corre en Cloudflare con la API real.

Diferencias con la versión de Docker: no completa las 34 paradas sin ubicación ni usa el GTFS de respaldo.

## Límites conocidos

- 34 paradas no tienen ubicación en la capa abierta. Sin ellas faltan las líneas turísticas BT1 y BT2 (50 salidas por día) y otros 7 viajes. Con credenciales se completan con `/buses/busstops`; falta comprobarlo con la API real.
- La Semana de Turismo y otras fechas con horario especial no están contempladas.
- `officialDifferenceS` en `/health` compara con el anuncio de la Intendencia, no con el paso real.
- En Docker, la memoria del limitador se pierde al reiniciar: reiniciar varias veces en un minuto puede superar el límite.

## Dependencias

- `wrangler`, solo de desarrollo: probar y subir el servidor a Cloudflare.
- `fastify`: servidor HTTP pedido en el documento original.
- `@fastify/compress`: respuestas comprimidas.
- `@fastify/rate-limit`: límite de pedidos por IP.
