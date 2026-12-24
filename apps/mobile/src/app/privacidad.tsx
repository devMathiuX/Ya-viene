import { useState } from "react";
import { clearHistory, useStopVisits, useTrips } from "../data/trips";
import { Button } from "../ui/parts";
import { Screen } from "../ui/screen";
import { Text } from "../ui/text";

const SECTIONS = [
  ["Ubicación", "Se usa solo en el teléfono, para ordenar las paradas cercanas y mostrarte en el mapa y calcular cómo llegar. No se guarda ni se envía. Por eso esas paradas muestran el horario teórico hasta que tocás una."],
  ["Cómo llegar", "Las direcciones y los horarios están guardados en la app. Lo que buscás, desde dónde salís y a dónde vas no se envían: el viaje se calcula en tu teléfono. Recién cuando tocás «Ver cuándo viene» se le piden al servidor los arribos de esa parada."],
  ["Qué se envía", "Cuando abrís una parada, y para actualizar tus favoritos, la app le pide a nuestro servidor los arribos de esas paradas. Cuando elegís una línea en el mapa, le pide dónde están sus ómnibus. El mapa viene dentro de la app: moverlo o acercarlo no envía nada. El pedido no lleva tu nombre, tu ubicación ni un identificador tuyo."],
  ["Qué guarda el servidor", "No guarda tu dirección IP ni qué paradas o líneas pediste. Para frenar abusos cuenta los pedidos en memoria con una clave que no permite saber de quién son. Como en cualquier conexión a internet, la empresa que aloja el servidor recibe tu dirección IP para poder responderte."],
  ["Qué queda en tu teléfono", "Tus favoritos, tus lugares (como casa o trabajo), los viajes que buscaste y las paradas que más mirás, además de las paradas y los horarios. Tus lugares y tus viajes no se envían. Se borran al desinstalar la app. En iPhone pueden quedar además en tu copia de seguridad de iCloud, si la usás."],
  ["Lo que no hay", "Anuncios, compras, cuentas de usuario, rastreo ni venta de datos."],
] as const;

export default function Privacy() {
  return (
    <Screen title="Tu privacidad">
      {SECTIONS.map(([title, text]) => (
        <Text key={title}>
          <Text kind="heading" accessibilityRole="header">{title}{"\n"}</Text>
          {text}
        </Text>
      ))}
      <ClearHistory />
    </Screen>
  );
}

/** Pide tocar dos veces, porque no se puede deshacer. */
function ClearHistory() {
  const count = useTrips().length + useStopVisits().length;
  const [asking, setAsking] = useState(false);
  if (count === 0) return null;
  return (
    <Button
      quiet label={asking ? "Tocá otra vez para borrarlos" : "Borrar viajes y paradas vistas"}
      onPress={() => {
        if (asking) clearHistory();
        setAsking(!asking);
      }}
    />
  );
}
