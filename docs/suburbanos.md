# Líneas suburbanas

Actualizado el 24/12/2026. Son las que unen Montevideo con Canelones y el sur de San José: COPSA, CUTCSA, CITA, COETC, UCOT, COME, Casanova y Tala-Pando-Montevideo.

## Qué hay

- 91 líneas, 7.560 viajes y 5.499 paradas. 738 de esas paradas son también del STM, y se muestran como una sola.
- Aparecen en las paradas, en la búsqueda, en el mapa y en «cómo llegar», mezcladas con las de Montevideo.
- **Solo horarios.** No encontramos una fuente pública con la posición de estos ómnibus.

## De dónde sale

Del Ministerio de Transporte y Obras Públicas: el [GTFS de horarios metropolitanos](https://catalogodatos.gub.uy/dataset/ministerio-de-transporte-y-obras-publicas-horarios-de-omnibus-en-lineas-interdepartamentales) y los [recorridos en KML](https://catalogodatos.gub.uy/dataset/ministerio-de-transporte-y-obras-publicas-recorridos-omnibus-suburbanos). `static/suburban.ts` los suma al paquete de horarios que GitHub arma cada madrugada, y le pregunta al catálogo cuál es la edición vigente. Si el sitio no responde, se conservan los del paquete anterior.

## Decisiones

- **Las horas que faltan se estiman.** Solo una de cada diez pasadas trae la hora. Las demás se calculan según la distancia recorrida entre los dos controles más cercanos.
- **Al vencer el horario se sigue mostrando, con un aviso.** El publicado vale hasta el 25/12/2026. Desde el 26, y hasta que salga otro, la app dice que es aproximado. La renovación entra sola.
- **Feriados:** la fuente no los trae. Se usa el de domingo, y el 24 y el 31 de diciembre el del día de la semana, siempre con el aviso. El 1/1 y el 1/5 no se muestra ninguno.
- Una parada del Ministerio y una del STM son la misma si están a 40 metros o menos y los ómnibus van en el mismo sentido.
- Los números de parada del Ministerio no se muestran: son un código interno, y 14 coinciden con los de otras paradas del STM. Adentro llevan una `m` adelante.

## Qué se probó

- **Estimación de horas:** en uno de cada cuatro viajes se tapó cada control intermedio y se lo estimó con los otros. En 14.731 casos, la mitad quedó a 1 minuto o menos, el 90 % a 4 o menos y el 99 % a 9 o menos. Mide la cuenta contra el horario publicado, no contra el ómnibus real.
- **Trazos:** 6 de los 410 recorridos no tienen un trazo utilizable y se dibujan uniendo las paradas con rectas.
- **«Cómo llegar»:** siete viajes con el horario del lunes 28/12/2026. Con los suburbanos la cuenta tarda más o menos el doble.

## Límites conocidos

- El Ministerio avisa que puede haber diferencias entre lo publicado y lo que se cumple.
- No comprobamos si todos los suburbanos levantan pasajeros para un viaje que empieza y termina dentro de Montevideo. «Cómo llegar» puede proponerlos.
- Faltan las líneas locales, que no salen de una ciudad o de Canelones, porque no encontramos sus datos abiertos.
