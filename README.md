<p align="center"><img src="sitio/img/logo.svg" alt="" width="112" height="112"></p>

<h1 align="center">Ya Viene</h1>

<p align="center">Cuántos minutos faltan para tu ómnibus en Montevideo, y los horarios de los suburbanos de Canelones.<br>Para Android y iPhone. Gratis, sin anuncios y sin registro.</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="sitio/img/inicio-oscuro.webp"><img src="sitio/img/inicio-claro.webp" alt="Pantalla de inicio, con el buscador, tus viajes, tus lugares y tus paradas favoritas" width="270"></picture>
  &nbsp;&nbsp;&nbsp;
  <picture><source media="(prefers-color-scheme: dark)" srcset="sitio/img/mapa-oscuro.webp"><img src="sitio/img/mapa-claro.webp" alt="Mapa con el recorrido de la línea 103 y sus ómnibus" width="270"></picture>
</p>

<p align="center"><sub>Capturas con ómnibus simulados.</sub></p>

**No es una app oficial.** No tiene relación con la Intendencia de Montevideo ni con el STM, ni con el Ministerio de Transporte.

## Qué podés hacer

- **Saber cómo llegar.** Escribís una dirección, un cruce o un lugar, y te dice qué ómnibus tomar, dónde combinar, con cuál llegás antes y con cuál hacés menos transbordos.
- **Tener a mano lo que más usás.** En el inicio están tus viajes frecuentes, tus lugares (casa, trabajo y los que quieras, con el ícono que elijas) y las paradas que más mirás.
- **Ver cuándo viene.** Guardás tus paradas con la estrella y las ves en el inicio, con los minutos que faltan para cada línea.
- **Encontrar una parada.** Por línea, por número de parada, por cruce de calles o mirando las que tenés cerca.
- **Seguir una línea en el mapa.** Con su recorrido, sus paradas y sus ómnibus en vivo.
- **Usarla sin internet.** Las paradas y los horarios quedan guardados en el teléfono.

## Qué quiere decir cada dato

| En la app | Qué es |
|---|---|
| **En vivo** | Sale de la posición del ómnibus en la calle |
| **Horario** | Es la hora teórica: el ómnibus puede pasar antes o después |
| **Íconos** | Si el ómnibus en vivo es eléctrico o tiene aire acondicionado, piso bajo o plataforma elevadora. Si falta uno, puede que no lo tenga o que no esté informado |

Si no hay dato, la app te lo dice. En algunos feriados el horario cambia y no está publicado: esos días se ven solo los ómnibus en vivo.

## Descargar

**Todavía no hay una versión para descargar.** Antes de publicar la primera estamos midiendo qué tan bien acierta. Cuando salga, va a estar en [Releases](https://github.com/devMathiuX/Ya-viene/releases): no se publica en Google Play ni en App Store.

- **Android:** se baja un archivo y se abre.
- **iPhone:** es más trabajoso. Hace falta una computadora la primera vez y, con una cuenta gratuita de Apple, renovarla cada 7 días.

Los pasos están en la [guía de instalación](docs/instalar.md).

## Tu privacidad

- **Tu ubicación no sale del teléfono.** Se usa ahí mismo para ordenar las paradas cercanas, mostrarte en el mapa y calcular cómo llegar. Las direcciones que buscás tampoco se envían.
- **No sabemos quién sos.** No hay cuentas ni rastreo, y el servidor no guarda tu dirección IP ni qué paradas mirás.
- **Tus lugares y tus viajes quedan en tu teléfono.** No se envían a ningún lado, y el historial se borra desde la política de privacidad de la app.
- **Tus favoritos también.** Para traer sus arribos, la app le pide esas paradas al servidor, sin tu nombre ni un identificador tuyo.

## Preguntas frecuentes

**¿Por qué dice «Horario» y no «En vivo»?** Porque no hay una posición reciente de ese ómnibus. En las paradas cercanas de la pantalla de inicio es siempre así: tocá una para verla en vivo.

**¿Funciona fuera de Montevideo?** También tiene las líneas suburbanas que unen Montevideo con Canelones y el sur de San José, pero solo con horarios: no hay datos en vivo de esos ómnibus. En la mayoría de sus paradas la hora es una estimación nuestra. No están las líneas locales de cada ciudad.

**¿Se actualiza sola?** No. Hay que bajar la versión nueva e instalarla encima. Los favoritos se conservan.

**¿Encontraste un error?** [Contanos qué pasó](https://github.com/devMathiuX/Ya-viene/issues), con la línea, la parada y la hora.

## De dónde salen los datos

- **Ómnibus y horarios:** Intendencia de Montevideo, con la API de Transporte Público y el conjunto de datos [«Horarios de ómnibus urbanos, por parada»](https://ckan.montevideo.gub.uy/dataset/horarios-de-omnibus-urbanos-por-parada-stm), bajo la Licencia de Datos Abiertos – Uruguay. No los mostramos tal cual: los combinamos y calculamos con ellos los minutos que faltan.
- **Suburbanos:** Ministerio de Transporte y Obras Públicas, [«Horarios de ómnibus en líneas interdepartamentales»](https://catalogodatos.gub.uy/dataset/ministerio-de-transporte-y-obras-publicas-horarios-de-omnibus-en-lineas-interdepartamentales) y [«Recorridos ómnibus suburbanos»](https://catalogodatos.gub.uy/dataset/ministerio-de-transporte-y-obras-publicas-recorridos-omnibus-suburbanos), con la Licencia de DAG de Uruguay. Fueron modificados: estimamos las horas que faltan y unimos las paradas que también son del STM.
- **Direcciones y cruces:** Intendencia de Montevideo, [«Direcciones oficiales de Montevideo»](https://ckan.montevideo.gub.uy/dataset/direcciones-oficiales-de-montevideo) y su servidor de mapas, con la misma licencia. Fuera de Montevideo, la Infraestructura de Datos Espaciales (IDEuy): [direcciones](https://catalogodatos.gub.uy/dataset/ide-direcciones-geograficas-del-uruguay) y [calles](https://catalogodatos.gub.uy/dataset/ide-ejes-vias-circulacion). Fueron modificados.
- **Mapa y lugares conocidos:** [© OpenStreetMap y sus colaboradores](https://www.openstreetmap.org/copyright), con licencia ODbL. El recorte de la zona sale de Protomaps.

<sub>¿Programás? El código se explica en [docs/desarrollo.md](docs/desarrollo.md).</sub>
