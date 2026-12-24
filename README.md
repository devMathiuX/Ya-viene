# Ya Viene

Cuántos minutos faltan para tu ómnibus en Montevideo. No es una app oficial.

Estado: fase 0, validación de los datos. Ver [docs/fase-0.md](docs/fase-0.md).

## Requisitos

Node.js 22.18 o posterior. Los scripts no usan dependencias; `npm install` solo hace falta para `npm run typecheck`.

## Medir la fase 0

1. Copiá `.env.example` como `.env` y completá el ID y el secreto de cliente.
2. `npm run fase0:probar -- --desde uruguay` prueba el token y cada endpoint, y baja el GTFS.
3. `npm run fase0:gtfs` compara `lineVariantId` con el GTFS.
4. `npm run fase0:registrar -- --parada 3991 --minutos 90` registra una hora y media de datos.
5. `npm run fase0:analizar -- --registro datos/registro-....jsonl` calcula el error.

Corré uno por vez: cada proceso cuenta sus propias llamadas y el límite de 10 por minuto es compartido.

## Pruebas

`npm test`
