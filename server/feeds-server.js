// Servidor independiente para producción: usa el mismo intermediario que feedsPlugin.js
// pero sin Vite. IIS le redirige las peticiones /api/... a este puerto.
import http from 'node:http'
import { handle, sendJson } from './feedsPlugin.js'

const PORT = Number(process.env.FEEDS_PORT) || 3001

const server = http.createServer((req, res) => {
  handle(req, res, () => sendJson(res, 404, { error: 'No encontrado' }))
    .catch((e) => sendJson(res, 500, { error: e.message }))
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Feeds escuchando en http://127.0.0.1:${PORT}`)
})