import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export default function Privacy() {
  return (
    <div className="wrap interior compact prose">
      <Link className="breadcrumbs" href="/">
        ← Volver a la vitrina
      </Link>
      <div className="page-heading">
        <p className="eyebrow">
          <ShieldCheck size={17} /> DATOS Y PRIVACIDAD
        </p>
        <h1>Privacidad</h1>
        <p>Información sobre el uso de datos en este prototipo académico.</p>
      </div>
      <h2>Datos que usamos</h2>
      <p>
        Usamos el nombre y correo para la cuenta y pedimos una dirección solo
        para el despacho. El carrito queda en tu navegador. Los eventos de
        navegación y compra usan un identificador de sesión para preparar
        recomendaciones y calcular métricas.
      </p>
      <h2>Quién puede acceder</h2>
      <p>
        El taller ve los pedidos que le corresponden y la dirección cuando hay
        despacho. La administración ve métricas y segmentos agregados en su
        panel. Las cuentas y la actividad inicial del modo demo son ficticias.
      </p>
      <h2>Asistente y pago</h2>
      <p>
        Si el operador habilita un proveedor de IA, el asistente comparte tu
        consulta y los datos de las piezas seleccionadas. Evita incluir
        información personal en el chat. El pago de prueba no solicita tarjeta
        ni mueve dinero.
      </p>
      <h2>Tus derechos</h2>
      <p>
        La protección de datos en Chile se rige por la Ley 19.628 y su
        modificación por la Ley 21.719 conforme a su vigencia. Para una puesta
        en producción, el operador debe publicar un canal para las solicitudes
        de acceso, rectificación, eliminación y otros derechos aplicables.
      </p>
    </div>
  );
}
