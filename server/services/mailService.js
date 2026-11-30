// Envío de correos con "transporte" intercambiable, elegido con MAIL_TRANSPORT en .env:
//
//   none    → sin correo (por omisión). mailEnabled() es false y los flujos que dependen del
//             correo se apagan: el registro va directo a "pendiente" para que un admin lo
//             apruebe en el panel, y la contraseña se recupera con el código de recuperación.
//   console → imprime el correo en la terminal del servidor. Sirve para probar los flujos con
//             correo (confirmar correo, avisos de aprobación…) sin proveedor.
//
// Para conectar un proveedor real (Amazon SES, SMTP…) basta con agregar otro transporte aquí
// con la misma firma send({ to, subject, text }) y poner su nombre en MAIL_TRANSPORT; el resto
// del código ya está listo (todo pregunta mailEnabled()).

import { config } from '../config/index.js'

// ¿Hay correo? Decide si se pide confirmar el correo al registrarse y si se mandan avisos.
export const mailEnabled = () => config.mail.transport !== 'none'

const transports = {
  none: async () => {}, // por si algo llama a send sin preguntar antes: no hace nada
  console: async ({ to, subject, text }) => {
    const line = '─'.repeat(72)
    console.log(`\n${line}\n✉  CORREO (modo consola, no se envió de verdad)\n   De:     ${config.mail.from}\n   Para:   ${to}\n   Asunto: ${subject}\n${line}\n${text}\n${line}\n`)
  },
}

export async function send({ to, subject, text }) {
  const transport = transports[config.mail.transport]
  if (!transport) throw new Error(`MAIL_TRANSPORT desconocido: "${config.mail.transport}" (disponibles: ${Object.keys(transports).join(', ')})`)
  await transport({ to, subject, text })
}

// Para flujos donde la respuesta no debe esperar al correo (ni tardar distinto según si se
// envió o no, lo que delataría si una cuenta existe): se manda en segundo plano y los errores
// solo se registran.
export function sendInBackground(message) {
  send(message).catch((e) => console.error('[mail] No se pudo enviar el correo:', e.message))
}

// Enlace a una vista de la página. Los tokens van después de "#": esa parte de la URL no
// viaja al servidor ni se filtra a otros sitios al cargar imágenes o seguir enlaces.
export const appLink = (route, params = {}) => `${config.mail.appUrl}#/${route}${Object.keys(params).length ? `?${new URLSearchParams(params)}` : ''}`
