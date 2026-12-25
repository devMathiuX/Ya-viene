# Cómo llegar

Actualizado el 24/12/2026.

## Qué hace

- Desde el buscador del inicio, o tocando un lugar guardado, muestra las formas de llegar en ómnibus, con hasta dos transbordos.
- Marca cuál llega antes, cuál tiene menos transbordos y con cuál se camina menos.
- Cada opción se abre paso a paso. «Ver cuándo viene» lleva a la parada, con el ómnibus en vivo.
- Busca direcciones, cruces, lugares conocidos y números de parada.

## Decisiones

- **Todo se calcula en el teléfono.** Ni lo que se busca, ni el origen, ni el destino se envían. Tampoco hay un servicio de mapas que pagar, y funciona sin conexión.
- **Las direcciones van dentro de la app** (`assets/places.json`, 1,9 MB). De cada calle se guardan solo las puertas necesarias para ubicar a las demás con un error de unos 20 metros.
- Una calle sola no alcanza para elegir: se pide el número o la esquina.
- El cálculo es RAPTOR (`src/lib/planner.ts`), sobre los mismos horarios que ya se descargan. `tripStatus` decide qué viajes corren, igual que en el resto de la app.
- Un transbordo más se ofrece solo si ahorra 6 minutos. Entre dos ómnibus se dejan al menos 3 minutos, porque el horario es aproximado.
- Las caminatas se estiman en línea recta más un 30 %, a 4,3 km/h: hasta 900 m para llegar a la parada y 350 m para combinar.
- Otra línea que hace el mismo tramo se muestra al lado de la primera, y no como otra opción.
- Un viaje entra en «Últimos viajes» recién al abrir una de sus opciones.

## Límites conocidos

- Las horas son teóricas. No se usan los ómnibus en vivo para elegir el trayecto.
- No tiene en cuenta el precio del boleto ni si una línea es diferencial.
- La caminata no sigue las calles: no sabe de vías, arroyos ni rejas.
- Fuera de Montevideo solo usa las líneas suburbanas: ver [suburbanos.md](suburbanos.md).
- En Canelones los nombres de calle se repiten: conviene agregar la localidad, como en «Artigas 500, Las Piedras».

## Renovar las direcciones

`npm run places --workspace @ya-viene/mobile`. Conviene hacerlo un par de veces por año. Baja las puertas y los cruces del servidor de mapas de la Intendencia, las de Canelones y San José de la IDEuy, y los lugares conocidos de OpenStreetMap. Con `--conservar-montevideo` deja las calles de Montevideo como están, por si ese servidor no responde: así se hizo el 24/12/2026. Si los servidores de OpenStreetMap no responden, se puede bajar la consulta aparte y pasarla con `--lugares`.

## Qué se probó

Se comparó con otro algoritmo (barrido de conexiones) en 150 pares de lugares al azar, con el horario del lunes 28/12/2026. En 128 dio la misma hora de llegada. En 20 llegaba hasta 6 minutos después, con menos transbordos, por la regla de arriba. En 2 proponía solo caminar: ahora, si hay que caminar más de 1 km, se muestra también el ómnibus.

En una computadora sin compilación de JavaScript, para acercarse a un teléfono, cada cálculo tardó entre 0,2 y 0,4 s. **Falta medirlo en un iPhone y un Android reales.**
