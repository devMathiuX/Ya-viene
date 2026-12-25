# Mapa

Actualizado el 24/12/2026. Es la parte del mapa de la fase 3.

## Qué hace

- Sin una línea elegida muestra las paradas, al acercarlo.
- Con una línea elegida muestra el recorrido hacia un destino, sus paradas y sus ómnibus en vivo, cada 15 s y solo con la pantalla a la vista. Nunca muestra todos los ómnibus de la ciudad.
- Al tocar una parada se ven sus líneas y se llega a sus arribos. Al tocar un ómnibus se ve de cuándo es su posición.
- Se llega también con «Ver en el mapa», desde una línea o una parada.

## Decisiones

- **MapLibre corre en un WebView, no como módulo nativo.** El módulo nativo no funciona en Expo Go y obligaría a compilar la app para probarla. El WebView viene incluido en Expo Go. Contra: en teléfonos lentos puede ser menos fluido. Si al medirlo no alcanza, se cambia solo `src/ui/map`.
- **El mapa de la ciudad va dentro de la app** (7 MB, más 1,7 MB de MapLibre). Cubre Montevideo, Canelones y el sur de San José. Las teselas pedidas a un servidor revelarían la zona que mira la persona. Así no se pide nada, funciona sin conexión y no hay alojamiento que pagar.
- La página del mapa tiene bloqueado el acceso a internet (`Content-Security-Policy`). La app le pasa los datos.
- Las letras del mapa se dibujan en el teléfono con Barlow. No hace falta bajar tipografías.
- El nivel de detalle guardado llega a 14; más cerca se agranda el mismo dibujo. Con el nivel 15, solo Montevideo pesaría 11 MB.
- El archivo del mapa se lee entero a la memoria. `File.open()` lo abre también para escribir, y eso falla en un iPhone porque los archivos de la app son de solo lectura: se veía el fondo sin las calles.
- Un ómnibus sale del mapa cuando su posición tiene más de 90 s, igual que en los arribos.

## Renovar los datos de las calles

El recorte es de Protomaps del 24/12/2026, con datos de OpenStreetMap (licencia ODbL). Conviene renovarlo un par de veces por año, con la [herramienta `pmtiles`](https://docs.protomaps.com/pmtiles/cli) y una fecha de la última semana:

```
pmtiles extract https://build.protomaps.com/AAAAMMDD.pmtiles apps/mobile/assets/map/zona.pmtiles --bbox=-56.68,-34.95,-55.36,-34.22 --maxzoom=14
```

## Qué se probó

En el navegador (Chromium, 390 × 844), con ómnibus simulados: elegir una línea, cambiar de destino, tocar paradas y ómnibus, ubicación dentro y fuera de la ciudad, modo claro y oscuro, y sin conexión. No hubo ningún pedido fuera del backend propio.

**Falta probarlo en un iPhone y un Android reales**, donde corre dentro de un WebView, y medir ahí la fluidez. Con lector de pantalla, el recorrido se sigue mejor desde la pantalla de la línea, que lista las paradas.

## Dependencias

| Paquete | Para qué |
|---|---|
| `react-native-webview` | Mostrar la página del mapa. Viene en Expo Go |
| `expo-file-system`, `expo-asset` | Leer del teléfono el archivo del mapa |
| `maplibre-gl`, `pmtiles`, `esbuild` | Solo para armar la página, que queda en `assets/map/map.html` |
