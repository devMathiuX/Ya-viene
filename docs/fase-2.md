# Fase 2: app

Actualizado el 24/12/2026.

## Resultado

Se probó en el navegador (Chromium, pantalla de 390 × 844) contra el backend con **ómnibus simulados** y horarios reales, con el reloj en el lunes 28/12 a las 18.

| Prueba | Resultado |
|---|---|
| Primera apertura: baja y guarda paradas y horarios | Lista en unos 4 s |
| Apertura con favoritos hasta ver datos en vivo | 0,9 s, con el servidor en la misma máquina |
| Parada abierta | Un pedido cada 15 s |
| Servidor caído o sin conexión | Horario teórico guardado y aviso. A los 90 s no queda ningún dato en vivo |
| Buscar sin conexión | Funciona |
| Paradas cercanas | Ningún pedido al servidor |
| Horario calculado en la app contra el del servidor, parada 3991 | Iguales |
| Compilación de JavaScript para Android y iOS | Sin errores |

**Falta el criterio de la fase:** probarla en un iPhone y un Android reales, también en modo avión. Los tiempos de arriba no sirven como medida de un teléfono de gama media.

## Decisiones

- **Las paradas cercanas no se consultan al servidor.** Pedirlas revelaría la zona de la persona. Muestran el horario teórico calculado en el teléfono, y en vivo recién al tocar una. Lo decidió mathiux.
- **Sin una respuesta del servidor de menos de 90 s, todo se muestra como horario teórico.** Se calcula con la misma función que usa el servidor.
- Una fila por línea y destino: el próximo grande y los siguientes en chico.
- Los minutos se redondean hacia abajo. Desde una hora se muestra la hora del reloj.
- El paquete se guarda en SQLite, que lee el JSON sin pasarlo por JavaScript. Cada versión va en un archivo nuevo, que reemplaza al anterior recién cuando está completo.
- Si el reloj del teléfono difiere más de un minuto del servidor, los minutos se cuentan con el del servidor.
- El permiso de ubicación se pide al tocar el botón, no al abrir la app.

## Inicio

Rehecho el 24/12/2026 a pedido de mathiux, con Moovit como referencia. No lleva nombre, logo ni hora.

- El orden es: a dónde vas, viajes frecuentes, tus lugares, últimos viajes, paradas favoritas, las que más mirás y las cercanas. «Acerca de» es un enlace al final.
- Un viaje es frecuente desde la segunda vez. Repetirlo antes de media hora no suma.
- Lugares, viajes y paradas vistas se guardan solo en el teléfono (`data/places.ts`, `data/trips.ts`). Si un viaje salió de la ubicación actual, esa ubicación no se guarda.
- Las paradas más vistas muestran el horario teórico, como las cercanas: solo las favoritas consultan al servidor desde el inicio.
- En iPhone, el color de la hora y la batería lo decide `statusBarStyle` del `Stack`, no `StatusBar`. Sin él quedaban blancas sobre el amarillo en modo oscuro.

## Límites conocidos

- El 24/12, el 31/12 y los feriados las paradas cercanas aparecen sin horario, porque la fuente no lo publica.
- Una compilación de producción necesita `EXPO_PUBLIC_API_URL` con la dirección del backend. Es una dirección pública, no un secreto.
- La versión web existe solo para probar.

## Dependencias

| Paquete | Para qué |
|---|---|
| `expo`, `expo-router`, `@tanstack/react-query`, `expo-sqlite` | Pedidas en el documento original |
| `expo-location` | Paradas cercanas |
| `expo-network` | Distinguir «sin conexión» de «servidor caído» y retomar al volver |
| `expo-font`, `@expo-google-fonts/barlow` | Tipografía |
| `react-native-svg` | Íconos, y el logo de la fase 3 |
| `expo-constants` | Encontrar el backend en desarrollo |
| `expo-splash-screen`, `expo-status-bar`, `expo-linking`, `react-native-screens`, `react-native-safe-area-context` | Las necesita Expo Router |
| `react-dom`, `react-native-web` | Probar en el navegador |

`overrides` en `package.json` fija las versiones de `reanimated`, `worklets` y `gesture-handler` que trae Expo Go. Con otras puede cerrarse al abrir.
