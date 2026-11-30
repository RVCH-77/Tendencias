import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import apiPlugin from './server/vitePlugin.js'

// apiPlugin: monta la API del servidor (server/app.js: inicio de sesión e intermediario con
// caché para Google, Reddit y Apple) dentro del servidor de Vite.
export default defineConfig({
  // Rutas relativas en el build: en el servidor la app vive en /tendencias/dist/, no en la
  // raíz, así que `assets/…` debe resolverse desde donde esté el index.html.
  base: './',
  plugins: [react(), apiPlugin()],
})
