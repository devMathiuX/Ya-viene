# Fase 0: validar los datos

Actualizado el 24/12/2026. Desde un servidor en la nube se probó el acceso sin credenciales. Lo demás espera las credenciales.

## Lo que ya se sabe

| Pregunta | Respuesta | Origen |
|---|---|---|
| ¿`lineVariantId` coincide con el GTFS? | Es el `shape_id` | Código de [mova](https://github.com/sebbge/mova). Comprobado en 3 variantes de Montevideo (3927, 9008 y 819) contra el GTFS publicado por [atlas-uruguay](https://github.com/ntgussoni/atlas-uruguay). Falta medirlo con todas |
| ¿Cuánto dura el token? | 300 s | Código de mova. Falta medirlo |
| ¿Hay bloqueo fuera de Uruguay? | No al conectarse desde nuestro servidor en la nube: la API y el servidor de token responden. Falta repetirlo con token | Prueba propia del 24/12/2026. Además, atlas-uruguay declara que actualiza el GTFS desde GitHub Actions |
| ¿Los horarios se pueden ubicar sobre los recorridos? | Sí, en 1.086 de 1.086 recorridos | Prueba propia con la geometría simplificada de atlas-uruguay |

## Diferencias con el documento original

- La especificación no declara autenticación en `/buses` ni en `version.txt`, pero sin token los dos responden 403, "Authentication parameters missing" (prueba propia). El cliente manda token siempre.
- La especificación y el manual de conexión publican URL de token distintas. Las dos responden y rechazan un pedido sin credenciales con 401. El script prueba las dos.
- La especificación dice que `timestamp` está en UTC. Hay respuestas reales con `-03:00` y `-03`. Se aceptan todas.
- El token dura 5 minutos, así que renovarlo consume parte del límite de 10 llamadas.
- `upcomingbuses` puede devolver `eta: 0` para un ómnibus a 18 km. Esos casos se cuentan aparte y no se toman como arribos.
- El GTFS vigente cubre del 21/12/2026 al 21/01/2027. Hay que actualizarlo todos los días.

## Cómo se mide

- Parada 3991, Av. Gral. San Martín y Vilardebó, en Reducto: 7 líneas (150, 155, 156, 158, 396, 404 y 456).
- La hora real de llegada se toma cuando la posición del ómnibus cruza la parada sobre su recorrido, interpolando entre dos posiciones con hasta 2 minutos de diferencia.
- Se comparan dos fuentes: el anuncio de `upcomingbuses` y nuestro cálculo.
- Cuentan los anuncios de menos de 10 minutos. Se descartan los de los últimos 20 minutos del registro, porque ahí solo se verían los ómnibus que se adelantaron.
- El criterio es un error mediano de hasta 2 minutos, con al menos 30 arribos distintos.

Límite del método: la hora real sale del GPS de la misma API. No detecta un ómnibus que pasa sin transmitir.

## Dependencias

Solo de desarrollo: `typescript` y `@types/node`, para comprobar los tipos.
