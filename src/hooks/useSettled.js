import { useEffect, useState } from 'react'

// Devuelve `value` cuando lleva `ms` sin cambiar. Sirve para no lanzar (y cancelar) una consulta
// cada vez que algo se recalcula mientras van llegando datos.
export default function useSettled(value, ms = 800) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return settled
}
