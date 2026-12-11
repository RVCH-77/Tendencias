// Las 32 entidades federativas de México con el código que usa Google Trends (ISO 3166-2:MX).
// Ojo: la Ciudad de México va con el código antiguo MX-DIF; Google responde 400 a MX-CMX.
//
//   short: abreviatura para espacios reducidos (comparaciones, listas).
// Los contornos para el mapa están en lib/mexicoMap.js (generado por scripts/build-mexico-map.mjs).

export const STATES = [
  { code: 'MX-AGU', name: 'Aguascalientes', short: 'Ags.' },
  { code: 'MX-BCN', name: 'Baja California', short: 'B.C.' },
  { code: 'MX-BCS', name: 'Baja California Sur', short: 'B.C.S.' },
  { code: 'MX-CAM', name: 'Campeche', short: 'Camp.' },
  { code: 'MX-CHP', name: 'Chiapas', short: 'Chis.' },
  { code: 'MX-CHH', name: 'Chihuahua', short: 'Chih.' },
  { code: 'MX-DIF', name: 'Ciudad de México', short: 'CDMX' },
  { code: 'MX-COA', name: 'Coahuila', short: 'Coah.' },
  { code: 'MX-COL', name: 'Colima', short: 'Col.' },
  { code: 'MX-DUR', name: 'Durango', short: 'Dgo.' },
  { code: 'MX-MEX', name: 'Estado de México', short: 'Edomex' },
  { code: 'MX-GUA', name: 'Guanajuato', short: 'Gto.' },
  { code: 'MX-GRO', name: 'Guerrero', short: 'Gro.' },
  { code: 'MX-HID', name: 'Hidalgo', short: 'Hgo.' },
  { code: 'MX-JAL', name: 'Jalisco', short: 'Jal.' },
  { code: 'MX-MIC', name: 'Michoacán', short: 'Mich.' },
  { code: 'MX-MOR', name: 'Morelos', short: 'Mor.' },
  { code: 'MX-NAY', name: 'Nayarit', short: 'Nay.' },
  { code: 'MX-NLE', name: 'Nuevo León', short: 'N.L.' },
  { code: 'MX-OAX', name: 'Oaxaca', short: 'Oax.' },
  { code: 'MX-PUE', name: 'Puebla', short: 'Pue.' },
  { code: 'MX-QUE', name: 'Querétaro', short: 'Qro.' },
  { code: 'MX-ROO', name: 'Quintana Roo', short: 'Q. Roo' },
  { code: 'MX-SLP', name: 'San Luis Potosí', short: 'S.L.P.' },
  { code: 'MX-SIN', name: 'Sinaloa', short: 'Sin.' },
  { code: 'MX-SON', name: 'Sonora', short: 'Son.' },
  { code: 'MX-TAB', name: 'Tabasco', short: 'Tab.' },
  { code: 'MX-TAM', name: 'Tamaulipas', short: 'Tamps.' },
  { code: 'MX-TLA', name: 'Tlaxcala', short: 'Tlax.' },
  { code: 'MX-VER', name: 'Veracruz', short: 'Ver.' },
  { code: 'MX-YUC', name: 'Yucatán', short: 'Yuc.' },
  { code: 'MX-ZAC', name: 'Zacatecas', short: 'Zac.' },
]

export const STATE_BY_CODE = Object.fromEntries(STATES.map((s) => [s.code, s]))

// Región en el formato que esperan las fuentes (como MEXICO en regions.js).
export const stateRegion = (code) => ({ id: code, label: STATE_BY_CODE[code]?.name ?? code, hl: 'es', gl: 'mx' })
