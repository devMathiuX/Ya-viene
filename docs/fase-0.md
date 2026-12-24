# Fase 0: validar los datos

Medido el 24/12/2026 contra la API real, desde un servidor en la nube. Falta la medición de la parada de Reducto en horario diurno.

## Resultados

| Pregunta | Resultado |
|---|---|
| ¿Funcionan los endpoints? | Sí, los 7 que usamos. Todos piden token: `/buses` responde 403 sin él |
| ¿Hay bloqueo fuera de Uruguay? | No desde nuestro servidor en la nube, con token. Desde Uruguay no se probó |
| ¿Cuánto dura el token? | 300 s. Las dos URL publicadas funcionan |
| ¿`lineVariantId` coincide con el GTFS? | Es el `shape_id`. Coincidieron, con la misma línea, los 61 ómnibus en circulación. De las 2.148 variantes de la API, 1.067 están en el GTFS; las otras 1.081 no |
| ¿Cada cuánto cambian las posiciones? | Mediana 15 s, percentil 90 18 s, percentil 99 33 s, consultando cada 15 s |
| ¿`frecuency` es la hora de salida del viaje? | Sí, con tolerancia: 48 de 60 exactas, 9 hasta 2 minutos, 2 hasta 10 y 1 lejana |

## Error de los arribos, registro nocturno

32 minutos desde las 3:37, 73 ómnibus, 94 paradas. Anuncios de menos de 10 minutos.

| Fuente | Arribos | Error mediano | Percentil 90 | Hasta 2 minutos |
|---|---|---|---|---|
| Cálculo propio | 102 | 0,74 min | 2,23 min | 86 % |
| `upcomingbuses` | 19 | 1,22 min | 2,11 min | 89 % |

En los 19 casos que se pueden comparar uno a uno, el error mediano fue 0,62 min con el cálculo propio y 1,22 min con `upcomingbuses`. Los ómnibus llegaron en general un minuto antes de lo que anunció la Intendencia.

Es una muestra nocturna, casi sin tránsito y con pocos arribos oficiales. No reemplaza la medición de Reducto, así que el criterio de la fase todavía no está cumplido.

## Trampas de la API

- **`timestamp` no es la hora del GPS.** Es la hora de la respuesta, igual para todos los ómnibus. Para descartar posiciones de más de 90 s hay que mirar cuándo cambiaron las coordenadas por última vez.
- **`distance` no es la distancia que falta.** Coincide con los metros ya recorridos desde el inicio. Un `eta: 0` con `distance: 18425` es un ómnibus en la parada.
- **El GTFS no trae feriados.** No hay `calendar_dates.txt`.
- **El calendario del GTFS termina el 31/12/2026**, aunque `feed_info.txt` dice que vale hasta el 21/01/2027. Si no publican uno nuevo, desde el 1/1/2027 no hay ningún servicio activo.
- La especificación dice que `timestamp` está en UTC, pero viene con `-03:00`.

## Cómo se mide

- Parada 3991, Av. Gral. San Martín y Vilardebó, en Reducto: 7 líneas (150, 155, 156, 158, 396, 404 y 456).
- La hora real de llegada se toma cuando la posición del ómnibus cruza la parada sobre su recorrido, interpolando entre dos posiciones con hasta 2 minutos de diferencia.
- Cuentan los anuncios de menos de 10 minutos. Se descartan los de los últimos 20 minutos del registro, porque ahí solo se verían los ómnibus que se adelantaron.
- El criterio es un error mediano de hasta 2 minutos, con al menos 30 arribos distintos.

Límite del método: la hora real sale del GPS de la misma API, igual que nuestro cálculo. No detecta un ómnibus que pasa sin transmitir ni un retraso del propio GPS.
