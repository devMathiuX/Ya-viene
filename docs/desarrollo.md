# Desarrollo

Actualizado el 24/12/2026. Cómo correr, probar y cambiar Ya Viene. Para publicar una versión, ver [publicar.md](publicar.md).

Cómo está hecha: [pulido.md](pulido.md), [como-llegar.md](como-llegar.md), [suburbanos.md](suburbanos.md), [mapa.md](mapa.md), [fase-2.md](fase-2.md), [fase-1.md](fase-1.md) y [fase-0.md](fase-0.md).

## Requisitos

Node.js 22.18 o posterior. Antes de cualquier comando, `npm install`.

## Levantar el backend

1. `npm start`. La primera vez baja los horarios abiertos de la Intendencia y tarda menos de un minuto.
2. Abrí http://localhost:8080/v1/stops/3991/arrivals.

Sin credenciales responde solo horarios teóricos. Para tener arribos en vivo, copiá `.env.example` como `.env` y completá el ID y el secreto de cliente.

El servidor publicado corre en Cloudflare: ver [publicar.md](publicar.md). Con Docker: `docker build -t ya-viene .` y `docker run -p 8080:8080 --env-file .env -v ya-viene:/datos ya-viene`. Tiene que haber una sola instancia, porque el límite de 10 llamadas por minuto es por cuenta.

## Ver la app

1. Dejá el backend andando con `npm start`.
2. En otra terminal, `npm run app`.
3. Instalá Expo Go en el teléfono, conectalo a la misma red wifi que la computadora y escaneá el código QR. En iPhone se escanea con la cámara.

Si el teléfono no llega al backend, permití Node.js en el Firewall de Windows para redes privadas. `npm run app:web` la abre en el navegador.

## Cambiar el mapa

El mapa de Montevideo (`apps/mobile/assets/map`) va dentro de la app. Después de tocar `apps/mobile/map`, corré `npm run map --workspace @ya-viene/mobile`. Cómo renovar los datos de las calles está en [mapa.md](mapa.md).

## Medir la fase 0

1. Copiá `.env.example` como `.env` y completá el ID y el secreto de cliente.
2. `npm run fase0:probar -- --desde uruguay` prueba el token y cada endpoint, y baja el GTFS.
3. `npm run fase0:gtfs` compara `lineVariantId` con el GTFS.
4. `npm run fase0:registrar -- --parada 3991 --minutos 90` registra una hora y media de datos.
5. `npm run fase0:analizar -- --registro datos/registro-....jsonl` calcula el error.

Corré uno por vez y con el backend apagado: cada proceso cuenta sus propias llamadas y el límite de 10 por minuto es compartido.

## Pruebas

`npm test`

`npm run typecheck` comprueba los tipos. `npm run carga -- --usuarios 1000 --segundos 90` simula usuarios contra una API simulada; necesita haber corrido `npm start` una vez.

## Página web

`sitio/` es la página de GitHub Pages. `node scripts/pagina.ts _site` la arma en `_site`, y `.github/workflows/pagina.yml` la publica cuando cambia en `main` o cuando termina de compilar una versión. Mientras no haya una versión con `.apk` y `.ipa`, la página dice que todavía no se puede descargar.

Para prenderla, con el repositorio público: [Settings > Pages](https://github.com/devMathiuX/Ya-viene/settings/pages), en **Source** elegí **GitHub Actions**. Después, Actions > Página > Run workflow. Queda en https://devmathiux.github.io/Ya-viene/.

No carga nada de otros sitios: la tipografía y las imágenes están en la carpeta. Los colores son los de `apps/mobile/src/ui/theme.ts`.
