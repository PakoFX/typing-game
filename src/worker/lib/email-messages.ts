/**
 * Lo que dice cada correo. El diseño está en email-template.ts.
 *
 * Es texto plano: la plantilla lo escapa.
 */
export interface EmailContent {
  subject: string;
  /** Recuperar la cuenta o avisar de un cambio: tiene envíos reservados cada día. */
  security?: true;
  /** Lo que se lee en la bandeja junto al asunto. */
  preview: string;
  title: string;
  lines: string[];
  /** Ficha con los datos importantes: etiqueta y valor. */
  facts: [string, string][];
  action: { label: string; url: string };
  /** Por dónde empezar. Solo en la bienvenida. */
  places?: { name: string; text: string; url: string }[];
  /** Por qué llegó y qué hacer si no fuiste tú. */
  note: string;
}

/** Estos cambios no se deshacen desde el juego: el contacto está en el aviso, ligado al pie. */
const NOT_ME_DONE = "Si no fuiste tú, escríbenos cuanto antes: el contacto está en el aviso de privacidad, aquí abajo.";
const NOT_ME = "Si no lo pediste, ignora este mensaje: no cambia nada.";

/** Fecha y hora del centro de México, donde está casi todo el público. */
const when = (now = new Date()) =>
  `${now.toLocaleString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })} (centro de México)`;

/** `confirmUrl` es null si el correo ya viene comprobado por Google. */
export function welcomeEmail(origin: string, username: string, confirmUrl: string | null): EmailContent {
  return {
    subject: `Te damos la bienvenida a Caballos, ${username}`,
    preview: confirmUrl ? "Confirma tu correo y sal a la pista." : "Tu cuenta está lista. Sal a la pista.",
    title: "Tu caballo está listo",
    lines: [
      "Desde ahora se guardan tus tiempos, tus récords y tus partidas.",
      confirmUrl
        ? "Confirma tu correo para poder recuperar la cuenta si pierdes la contraseña."
        : "Entras con Google, así que no tienes otra contraseña que recordar.",
    ],
    facts: [["Jinete", username], ...(confirmUrl ? [["El enlace vence", "en 24 horas"] as [string, string]] : [])],
    action: confirmUrl ? { label: "Confirmar mi correo", url: confirmUrl } : { label: "Salir a la pista", url: origin },
    places: [
      { name: "Reto del día", text: "La misma frase para todos, nueva cada medianoche.", url: `${origin}/?reto=1` },
      { name: "Sala privada", text: "Invita a tus amistades con un enlace o corre contra bots.", url: origin },
      { name: "Establo", text: "Monturas y sombreros que se ganan jugando.", url: origin },
    ],
    note: confirmUrl
      ? "Te escribimos porque alguien usó este correo al crear una cuenta en Caballos. Si no fuiste tú, ignora el mensaje: sin confirmar, el correo no queda ligado."
      : "Te escribimos porque creaste una cuenta en Caballos con Google.",
  };
}

export function confirmEmailMessage(username: string, url: string): EmailContent {
  return {
    subject: "Confirma tu correo en Caballos",
    preview: "Así podrás recuperar tu cuenta con este correo.",
    title: "Confirma tu correo",
    lines: ["Con este correo podrás recuperar tu cuenta si pierdes la contraseña."],
    facts: [["Jinete", username], ["El enlace vence", "en 24 horas"]],
    action: { label: "Confirmar mi correo", url },
    note: NOT_ME,
  };
}

export function emailInUseMessage(origin: string): EmailContent {
  return {
    subject: "Este correo ya tiene cuenta en Caballos",
    preview: "Alguien quiso usarlo en otra cuenta.",
    title: "Ya tienes cuenta",
    lines: [
      "Alguien quiso usar este correo en otra cuenta, pero ya está ligado a una.",
      "Si fuiste tú y no recuerdas la contraseña, usa «Olvidé mi contraseña» al entrar.",
    ],
    facts: [],
    action: { label: "Ir a Caballos", url: origin },
    note: "Si no fuiste tú, ignora este mensaje: tu cuenta no cambió.",
  };
}

export function resetMessage(username: string, url: string): EmailContent {
  return {
    security: true,
    subject: "Elige una contraseña nueva para Caballos",
    preview: "El enlace vence en 30 minutos.",
    title: "Elige otra contraseña",
    lines: ["Recibimos tu solicitud para recuperar la cuenta. Al guardar la contraseña nueva se cerrará la sesión en los demás dispositivos."],
    facts: [["Jinete", username], ["El enlace vence", "en 30 minutos"], ["Sirve", "una sola vez"]],
    action: { label: "Elegir contraseña", url },
    note: "Si no lo pediste, ignora este mensaje: tu contraseña sigue siendo la misma.",
  };
}

export function passwordChangedMessage(origin: string, username: string): EmailContent {
  return {
    security: true,
    subject: "Tu contraseña de Caballos cambió",
    preview: "Si fuiste tú, no tienes que hacer nada.",
    title: "Contraseña cambiada",
    lines: ["Tu contraseña nueva ya funciona y se cerró la sesión en los demás dispositivos."],
    facts: [["Jinete", username], ["Cuándo", when()]],
    action: { label: "Ir a Caballos", url: origin },
    note: "Si no fuiste tú, entra a Caballos y usa «Olvidé mi contraseña» con este correo cuanto antes.",
  };
}

/** Va a la dirección anterior: es la única que puede notar un cambio ajeno. */
export function emailChangedMessage(origin: string, username: string): EmailContent {
  return {
    security: true,
    subject: "Tu cuenta de Caballos cambió de correo",
    preview: "Este correo ya no sirve para recuperarla.",
    title: "Cambió tu correo",
    lines: ["Tu cuenta ahora usa otra dirección. Este correo ya no sirve para recuperarla."],
    facts: [["Jinete", username], ["Cuándo", when()]],
    action: { label: "Revisar mi cuenta", url: origin },
    note: NOT_ME_DONE,
  };
}

export function googleLinkedMessage(origin: string, username: string): EmailContent {
  return {
    security: true,
    subject: "Conectaste Google a tu cuenta de Caballos",
    preview: "Ya puedes entrar con Google.",
    title: "Google conectado",
    lines: ["Desde ahora también puedes entrar con tu cuenta de Google."],
    facts: [["Jinete", username], ["Cuándo", when()]],
    action: { label: "Ir a Caballos", url: origin },
    note: "Si no fuiste tú, entra a «Mi ficha», desconecta Google y cambia tu contraseña cuanto antes.",
  };
}

export function googleUnlinkedMessage(origin: string, username: string): EmailContent {
  return {
    security: true,
    subject: "Desconectaste Google de tu cuenta de Caballos",
    preview: "Desde ahora entras con tu usuario y contraseña.",
    title: "Google desconectado",
    lines: ["Desde ahora entras con tu usuario y contraseña. Se cerró la sesión en los demás dispositivos."],
    facts: [["Jinete", username], ["Cuándo", when()]],
    action: { label: "Ir a Caballos", url: origin },
    note: "Si no fuiste tú, entra a Caballos y usa «Olvidé mi contraseña» con este correo cuanto antes.",
  };
}
