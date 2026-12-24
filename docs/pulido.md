# Logo, estados y accesibilidad

Actualizado el 24/12/2026. Completa la fase 3 junto con [mapa.md](mapa.md).

## Logo

Dos recorridos que se unen en una parada y forman una «y». Es un solo trazo, en `apps/mobile/assets/brand`:

| Archivo | Uso |
|---|---|
| `logo.svg`, `marca.svg` | Original con y sin fondo |
| `icon.png` | iPhone y Android anteriores a la versión 8 |
| `icon-ios-dark.png`, `icon-ios-tinted.png` | iPhone con íconos oscuros o de color |
| `android-foreground.png`, `android-monochrome.png` | Ícono adaptable y con el color del teléfono. El dibujo entra en la zona segura |
| `splash.png` | Pantalla de arranque |

`icon-ios-tinted.png` lleva el fondo negro a propósito. Es el que usa el iPhone con los íconos en blanco y negro o de un color, y Expo rellena de blanco lo transparente: sin fondo, el dibujo blanco no se ve.

El mismo trazo está copiado en `src/ui/logo.tsx`. Si cambia uno, hay que cambiar los dos y volver a exportar los PNG.

Expo Go muestra su propio ícono. El de Ya Viene se ve recién en una versión instalada.

## Estados

| Estado | Qué se ve |
|---|---|
| Cargando | El lugar de las filas, para que la pantalla no salte |
| Primera descarga | Qué está bajando y que es una sola vez |
| Sin conexión, API caída | Aviso, y de dónde salen los datos que quedan a la vista |
| Datos viejos | A los 90 s lo que era en vivo pasa a horario teórico. Si el horario guardado venció, se dice |
| Sin permiso de ubicación | Cómo permitirla. Favoritos y Buscar siguen funcionando |
| Sin ómnibus | Se distingue de «no sabemos» y de un día especial sin servicio conocido |
| Error inesperado | Mensaje con «Reintentar» en lugar de una pantalla en blanco |

Antes, un horario vencido o un día especial podían decir en Inicio que no había ómnibus, cuando en realidad no se sabía.

## Accesibilidad

- Contraste AA en los dos modos. El valor más bajo de un texto es 4,95:1 (verde sobre el fondo claro).
- Todos los botones y enlaces miden al menos 48 × 48 y tienen nombre para el lector de pantalla.
- Con el texto muy ampliado (1,5 o más), los minutos pasan al lado del número de línea y el destino va debajo, sin cortarse.
- Con «reducir movimiento» no se mueve nada, y las pantallas cambian con un fundido.

## Rendimiento

| Medida | Objetivo | Valor | Cómo |
|---|---|---|---|
| `/arrivals`, percentil 95 en el servidor | 150 ms | 0,9 ms | 1.000 usuarios simulados durante 60 s, en la misma máquina |
| Llamadas a la API en un minuto | 10 | 8 | La misma prueba, con la API simulada |
| Apertura con favoritos guardados | 1 s | **Sin medir en un teléfono** | En el navegador, con el procesador frenado 4 veces: mediana de 2 s. Incluye cargar SQLite para navegador, que en el teléfono no existe |
| Arribos al día con 4G | 2 s | **Sin medir** | |
| Listas y mapa sin tirones | | **Sin medir en un teléfono** | En el navegador frenado 4 veces, Inicio no bloquea la pantalla; escribir en Buscar la bloquea unos 0,1 s por letra |

El código de la app pesa 3,2 MB por plataforma. Lo que falta necesita un Android de gama media con una compilación de producción.

## Qué se probó

En el navegador (Chromium, 390 × 844), con ómnibus simulados: cada estado de la tabla menos el error inesperado y la ubicación bloqueada o apagada, en modo oscuro; Inicio, Parada y Acerca de también en modo claro; y el texto al doble, imitado agrandando las letras. Los íconos se comprobaron en los proyectos de Android y iOS que genera Expo.

**Falta en teléfonos reales:** VoiceOver, TalkBack, el texto ampliado del sistema y los íconos instalados.

## Dependencias

`expo-system-ui`: sin ella, Android instalado no sigue el modo claro u oscuro del sistema.
