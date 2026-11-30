// Reglas de "Tendencias ahora" de Google que comparten la página y el servidor (el historial por
// estado, server/services/trendHistoryService.js). Sin dependencias: se puede importar de los dos lados.

// Clave para reconocer el mismo tema aunque Google lo escriba distinto en cada estado:
// sin acentos ni mayúsculas, y los enfrentamientos ("monterrey - pachuca", "Pachuca vs.
// Monterrey") con sus dos lados en orden alfabético.
export function topicKey(title) {
  const plain = String(title)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+(?:-|–|vs\.?|v\.?)\s+/g, ' vs ')
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const sides = plain.split(' vs ')
  return sides.length === 2 ? sides.map((s) => s.trim()).sort().join(' vs ') : plain
}

// "2000+" → 2000, "20K+" → 20000, "1M+" → 1000000
export function parseTraffic(label) {
  const m = String(label).replace(/,/g, '').match(/([\d.]+)\s*([KM])?/i)
  if (!m) return 0
  const mult = { K: 1e3, M: 1e6 }[m[2]?.toUpperCase()] ?? 1
  return Number(m[1]) * mult
}
