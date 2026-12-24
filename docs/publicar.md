# Publicar una versión

Actualizado el 24/12/2026. La app se distribuye solo por GitHub. Hacen falta un servidor prendido, la firma de Android y una etiqueta.

## 1. Secreto nuevo de la API

El secreto actual se compartió por chat. Antes de publicar, generá otro en [Montevideo API](https://api.montevideo.gub.uy) > Mis aplicaciones, o creá una aplicación nueva y borrá la anterior. Guardalo solo en tu `.env`.

## 2. Servidor

Sin servidor la app no puede bajar las paradas ni los horarios, así que no sirve ni sin conexión. La Intendencia además [exige un backend propio](https://api.montevideo.gub.uy/condicionesdeuso).

Corre en el plan gratuito de Cloudflare Workers, sin tarjeta. `apps/api/wrangler.jsonc` ya tiene la configuración.

1. Creá una cuenta en [Cloudflare](https://dash.cloudflare.com/sign-up/workers-and-pages).
2. En PowerShell, dentro del proyecto: `npm install` y después `npx wrangler login`.
3. `npm run desplegar` sube el servidor y las credenciales de tu `.env`. La primera vez pide elegir un nombre para la dirección. **Va a quedar a la vista de todos**, así que no uses tu nombre completo ni tu correo.
4. Al final muestra la dirección, como `https://ya-viene.<nombre>.workers.dev`. Abrila con `/health` al final: en un par de minutos tiene que decir `"status":"ok"` y `"live":"ok"`.

Si después de cinco minutos dice `"live":"off"` o `"stale"`, corré `npm run desplegar:registro` para ver el motivo.

Está en marcha desde el 24/12/2026 en https://ya-viene.mathiux777.workers.dev/health, y la Intendencia le responde.

Mientras ese servidor esté prendido, no corras otro con las mismas credenciales: el límite de 10 llamadas por minuto es por cuenta. Para dejarlo libre un rato, por ejemplo para medir, agregá el rango en `PAUSAS`, dentro de `apps/api/wrangler.jsonc`: mientras tanto la app muestra horarios teóricos. Para actualizarlo, de nuevo `npm run desplegar`. Para volver a la versión anterior, `npx wrangler rollback --config apps/api/wrangler.jsonc`.

### Límites

| Límite gratuito por día | Uso fijo | Queda |
|---|---|---|
| [100.000 pedidos](https://developers.cloudflare.com/durable-objects/platform/pricing/) | Unos 6.000 | Unos 94.000 |
| 13.000 GB-s de proceso | Unos 11.000 | No depende de cuánta gente la use |

Una parada abierta hace 4 pedidos por minuto, y cada favorito en Inicio, otros 4. Con visitas de 20 pedidos alcanza para unas 4.700 por día.

Si se termina el cupo, no se cobra nada: la app muestra los horarios teóricos guardados y los datos en vivo vuelven a las 21:00, cuando se renueva.

Alguien que quiera molestar puede gastar el cupo a propósito. El límite de 300 pedidos por minuto y por IP protege el cálculo, no el cupo.

### Por qué no Supabase

Su plan gratuito también alcanza para empezar, pero para mucha menos gente:

| | Cloudflare | Supabase |
|---|---|---|
| Pedidos | 100.000 por día | [500.000 por mes](https://supabase.com/docs/guides/platform/billing-on-supabase) |
| Menos las consultas a la Intendencia | Unos 94.000 por día | Unos 10.800 por día |
| Tráfico | Sin límite | 5 GB por mes: unas 9.000 descargas de horarios |
| Un proceso que recuerde las posiciones | Sí | No. Habría que guardarlas y leerlas de la base en cada pedido |

### Horarios

GitHub los arma todas las madrugadas (`.github/workflows/horarios.yml`) y los deja en la rama `horarios`, porque no entran en la memoria de Cloudflare. El servidor busca cambios cada 3 horas. Si falla, sigue con los que tenía; en `/health`, `ageHours` dice de hace cuántas horas son.

La rama solo se puede leer si el repositorio es público.

### Otro alojamiento

El `Dockerfile` corre el mismo servidor en cualquier lado, con una sola instancia. Si hay un proxy adelante, configurá `TRUST_PROXY` o `CLIENT_IP_HEADER`; si no, todas las personas comparten un solo límite de pedidos.

## 3. Firma de Android

Una sola vez, en Git Bash: `bash scripts/crear-firma.sh`.

**Guardá `ya-viene-firma.p12` y su contraseña en un lugar seguro, fuera del repositorio.** Android solo actualiza una app si la versión nueva tiene la misma firma. Si la perdés, todos tienen que desinstalar y perder sus favoritos.

En GitHub, [Settings > Secrets and variables > Actions](https://github.com/devMathiuX/Ya-viene/settings/secrets/actions):

| Tipo | Nombre | Valor |
|---|---|---|
| Secret | `ANDROID_KEYSTORE_BASE64` | El contenido de `ya-viene-firma.p12.base64` |
| Secret | `ANDROID_KEYSTORE_PASSWORD` | La contraseña que mostró el script |
| Variable, opcional | `API_URL` | Solo si cambia la dirección del servidor. Sin ella se usa la que está en marcha |

La dirección del servidor queda dentro de la app. Si cambia, las versiones ya instaladas dejan de recibir datos.

## 4. Publicar

```
git tag v1.0.0
git push origin v1.0.0
```

GitHub compila los dos archivos y los publica en Releases. Tarda poco más de media hora. Si falta la firma o la dirección del servidor, se detiene y lo dice.

Para una prueba sin publicar: Actions > Compilar > Run workflow. Sin la firma cargada sale un APK marcado como `prueba`, que no hay que distribuir.

Compilar es gratis mientras el repositorio sea público.

## Verificación de Google

Desde 2027 Android va a pedir que las apps de afuera de las tiendas estén [registradas por un desarrollador](https://developer.android.com/developer-verification/guides). Google no publicó el mes ni una fecha para Uruguay. Las opciones:

| | Costo | Quién puede instalar |
|---|---|---|
| No registrarse | Nada | Quien active el permiso especial, con un día de espera |
| Cuenta limitada | Nada, sin documento | Hasta 50 teléfonos |
| Cuenta completa | US$ 25, con documento | Cualquiera, como hoy |

## iPhone con cuenta paga

El IPA sale sin firmar y cada persona lo firma con su cuenta: ver [instalar.md](instalar.md). Con el programa de desarrolladores de Apple (US$ 99 por año) hay otras dos formas, que requieren agregar la firma a la compilación:

- **Ad hoc:** hasta 100 iPhone por año, registrados uno por uno. Se instala sin programas de terceros.
- **TestFlight:** hasta 10.000 personas con un enlace. Cada versión dura 90 días y Apple revisa la primera.
