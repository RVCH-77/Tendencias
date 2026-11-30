// Utilidades de terminal para la CLI: argumentos, contraseñas sin mostrarlas y cierre ordenado.

import { createInterface } from 'node:readline'
import { closeDb } from '../db/connection.js'
import { AppError } from '../utils/errors.js'

// npm run x -- cmd nombre --opcion valor …  →  { cmd, name, rest, option('--opcion') }
export function parseArgs(argv = process.argv.slice(2)) {
  const [cmd, name, ...rest] = argv
  return {
    cmd,
    name,
    rest,
    option(flag) {
      const i = rest.indexOf(flag)
      return i >= 0 ? rest[i + 1] : undefined
    },
    has: (flag) => rest.includes(flag),
  }
}

// Sin terminal (stdin redirigido) se leen las líneas tal cual; con terminal no se muestra lo escrito.
const pipedLines = process.stdin.isTTY ? null : createInterface({ input: process.stdin })[Symbol.asyncIterator]()
export const isPiped = Boolean(pipedLines)

export async function askHidden(question) {
  if (pipedLines) return ((await pipedLines.next()).value ?? '').replace(/^﻿/, '') // PowerShell antepone un BOM
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  const mask = (s) => s.replace(/[^\r\n]/g, '*')
  rl._writeToOutput = (s) => rl.output.write(s.startsWith(question) ? question + mask(s.slice(question.length)) : mask(s))
  const answer = await new Promise((resolve) => rl.question(question, resolve))
  rl.close()
  process.stdout.write('\n')
  return answer
}

// Pide la contraseña dos veces y la valida con `validate` (lanza AppError si no sirve).
// En modo interactivo vuelve a preguntar; con stdin redirigido, falla a la primera.
export async function askNewPassword(validate) {
  for (;;) {
    const p1 = await askHidden('Contraseña nueva: ')
    try {
      validate(p1)
    } catch (e) {
      if (!(e instanceof AppError) || isPiped) throw e
      console.log(`  ✗ ${e.message}`)
      continue
    }
    const p2 = await askHidden('Repite la contraseña: ')
    if (p1 === p2) return p1
    if (isPiped) throw new AppError(400, 'Las contraseñas no coinciden.')
    console.log('  ✗ No coinciden.')
  }
}

// Ejecuta el comando, muestra los errores conocidos sin traza y cierra la conexión.
export async function runCli(main) {
  let code = 0
  try {
    await main()
  } catch (e) {
    console.error('✗', e.message)
    if (!(e instanceof AppError)) console.error(e.stack)
    code = 1
  }
  await closeDb().catch(() => {})
  process.exit(code || process.exitCode || 0)
}
