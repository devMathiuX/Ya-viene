# Publicar una versión

Actualizado el 24/12/2026. La app se distribuye solo por GitHub. Hacen falta un servidor prendido, la firma de Android y una etiqueta.

## 1. Secreto nuevo de la API

El secreto actual se compartió por chat. Antes de publicar, generá otro en [Montevideo API](https://api.montevideo.gub.uy) > Mis aplicaciones, o creá una aplicación nueva y borrá la anterior. Guardalo solo en tu `.env`.

## 2. Servidor

Sin servidor la app no puede bajar las paradas ni los horarios, así que no sirve ni sin conexión. La Intendencia además [exige un backend propio](https://api.montevideo.gub.uy/condicionesdeuso).

`fly.toml` está preparado para [Fly.io](https://fly.io) en Ashburn, Estados Unidos: una máquina de 512 MB siempre prendida.

| | Por mes |
|---|---|
| Máquina `shared-cpu-1x` de 512 MB | US$ 3,69 |
| Tráfico hacia Sudamérica | US$ 0,04 por GB. Cada persona baja unos 540 KB cuando cambian los horarios |
| Crédito del [plan gratuito](https://docs.fly.io/about/free-plan.md), con tarjeta cargada | − US$ 5 |

Mientras el consumo no pase de US$ 5 no se paga. Si pasa, la cuenta cambia sola al plan por uso y se cobra la diferencia.

En PowerShell, dentro del proyecto:

1. `iwr https://fly.io/install.ps1 -useb | iex` instala `fly`. Abrí otra terminal después.
2. `fly auth signup` crea la cuenta. Cargá una tarjeta: sin ella las máquinas se apagan a los 5 minutos.
3. `fly apps create ya-viene`. Si el nombre está ocupado, usá otro y cambialo en `fly.toml`.
4. `Get-Content .env | fly secrets import --stage` carga las credenciales sin mostrarlas.
5. `fly deploy --ha=false`. **No omitas `--ha=false`:** con dos máquinas se superaría el límite de 10 llamadas por minuto, que es por cuenta.
6. `fly scale count 1` confirma que haya una sola.
7. Abrí `https://ya-viene.fly.dev/health`. En un par de minutos tiene que decir `"status":"ok"` y `"live":"ok"`.

Mientras ese servidor esté prendido, no corras otro con las mismas credenciales. Para actualizarlo, `fly deploy --ha=false`. Para ver qué pasa, `fly logs`. Para volver atrás, `fly releases --image` y `fly deploy --ha=false --image <imagen>`.

No hay nada que respaldar: los horarios se vuelven a bajar al arrancar y no se guardan datos de nadie.

En otro alojamiento sirve el mismo `Dockerfile`. Si hay un proxy adelante, configurá `TRUST_PROXY` o `CLIENT_IP_HEADER`; si no, todas las personas comparten un solo límite de pedidos.

## 3. Firma de Android

Una sola vez, en Git Bash: `bash scripts/crear-firma.sh`.

**Guardá `ya-viene-firma.p12` y su contraseña en un lugar seguro, fuera del repositorio.** Android solo actualiza una app si la versión nueva tiene la misma firma. Si la perdés, todos tienen que desinstalar y perder sus favoritos.

En GitHub, [Settings > Secrets and variables > Actions](https://github.com/devMathiuX/Ya-viene/settings/secrets/actions):

| Tipo | Nombre | Valor |
|---|---|---|
| Secret | `ANDROID_KEYSTORE_BASE64` | El contenido de `ya-viene-firma.p12.base64` |
| Secret | `ANDROID_KEYSTORE_PASSWORD` | La contraseña que mostró el script |
| Variable | `API_URL` | `https://ya-viene.fly.dev` |

La dirección del servidor queda dentro de la app. Si cambia, las versiones ya instaladas dejan de recibir datos.

## 4. Publicar

```
git tag v1.0.0
git push origin v1.0.0
```

GitHub compila los dos archivos y los publica en Releases. Tarda poco más de media hora. Si falta la firma o la dirección del servidor, se detiene y lo dice.

Para una prueba sin publicar: Actions > Compilar > Run workflow. Sin la firma cargada sale un APK marcado como `prueba`, que no hay que distribuir.

Compilar es gratis en un repositorio público. En uno privado, el plan gratuito de GitHub [incluye US$ 12 por mes](https://docs.github.com/en/billing/concepts/product-billing/github-actions) y cada versión gasta unos US$ 0,60. Sin tarjeta cargada, al terminarse el crédito las compilaciones se bloquean y no se cobra nada.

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
