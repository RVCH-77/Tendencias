// Carga el archivo .env de la raíz del proyecto en process.env (solo en el servidor).
//
// Vite lee .env por su cuenta, pero solo entrega al navegador las variables VITE_…; las de
// la base de datos (DB_…, MSSQL_…, MYSQL_…) se quedan aquí, del lado de Node, y nunca llegan
// al código que se compila para la página. Las variables que ya existan en el entorno
// tienen prioridad sobre las del archivo.
//
// Las VITE_… no se copian: este archivo también se carga dentro de vite.config.js (por el
// plugin de la API), y Vite da prioridad a lo que ya está en process.env. Si se copiaran, el
// VITE_API_BASE vacío de .env ganaría al de .env.production y el build saldría sin /tendencias.

import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

const file = fileURLToPath(new URL('../../.env', import.meta.url))
if (existsSync(file)) {
  for (const [key, value] of Object.entries(parseEnv(readFileSync(file, 'utf8')))) {
    if (!key.startsWith('VITE_') && process.env[key] === undefined) process.env[key] = value
  }
}
