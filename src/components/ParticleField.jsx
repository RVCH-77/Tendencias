import { useEffect, useRef } from 'react'
import { THEME_CHANGED } from '../utils/theme.js'

// Fondo de partículas que reacciona al mouse (canvas a pantalla completa, detrás del contenido).
//
// - Las partículas flotan y se unen con líneas cuando están cerca.
// - Cerca del cursor (o del dedo, en pantallas táctiles) se apartan (`repel`) y se dibuja una
//   línea hacia él.
// - Colores: los toma de las variables --accent, --accent-2 y --accent-3 de styles.css, así
//   siguen el modo claro/oscuro sin tocar este archivo.
// - Respeta "reducir movimiento" del sistema (se dibuja una vez, quieto), se pausa cuando la
//   pestaña no está visible y ajusta la cantidad al tamaño de la ventana.
//
//   density: partículas por cada 10 000 px² (aprox.). intensity: 0–1, opacidad general.
//
// Rendimiento (es un fondo: no debe gastar batería ni GPU):
//   · se dibuja a ~30 cuadros por segundo (el movimiento se calcula igual que a 60);
//   · las líneas se agrupan por color y opacidad: una docena de trazos por cuadro en vez de uno
//     por cada par de partículas;
//   · en pantallas táctiles (celular, tablet) hay menos partículas y menos resolución.

const LINK = 120 // distancia máxima para unir dos partículas (px)
const MOUSE_RADIUS = 160 // alcance del cursor (px)
const MAX_PARTICLES = 140
const SPEED_MIN = 0.25 // velocidad propia de cada partícula (px por cuadro, ~60 cuadros/s)
const SPEED_MAX = 0.7
const FRAME_MS = 1000 / 30 // ~30 cuadros por segundo
const STEP_MS = 1000 / 60 // el movimiento está pensado por cuadro a 60/s
const ALPHA_LEVELS = 4 // opacidades distintas de las líneas (para agruparlas)
const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
const WANDER = 0.08 // cuánto puede girar su dirección en cada cuadro
const RETURN = 0.04 // qué tan rápido vuelven a su paseo tras el empuje del mouse

function readColors() {
  const css = getComputedStyle(document.documentElement)
  return ['--accent', '--accent-2', '--accent-3'].map((v) => css.getPropertyValue(v).trim() || '#6366f1')
}

export default function ParticleField({ density = 1, intensity = 1, repel = true, className = '' }) {
  const ref = useRef(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const darkMode = window.matchMedia('(prefers-color-scheme: dark)')
    const mouse = { x: -9999, y: -9999, active: false }
    let colors = readColors()
    let particles = []
    let width = 0
    let height = 0
    let frame = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = width * dpr
      canvas.height = height * dpr
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const target = Math.min(MAX_PARTICLES, Math.round(((width * height) / 10_000) * density * (touch ? 0.6 : 1)))
      while (particles.length < target) {
        const speed = SPEED_MIN + Math.random() * (SPEED_MAX - SPEED_MIN)
        const angle = Math.random() * Math.PI * 2
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          angle, // dirección de su deriva propia; cambia poco a poco
          speed,
          r: 1.2 + Math.random() * 1.8,
          c: Math.floor(Math.random() * 3),
        })
      }
      particles.length = target
      for (const p of particles) {
        p.x = Math.min(p.x, width)
        p.y = Math.min(p.y, height)
      }
    }

    // Mueve las partículas un cuadro (a 60/s).
    const step = () => {
      for (const p of particles) {
        // Empuje del cursor: más fuerte cuanto más cerca.
        if (mouse.active) {
          const dx = p.x - mouse.x
          const dy = p.y - mouse.y
          const d = Math.hypot(dx, dy)
          if (d < MOUSE_RADIUS && d > 0.1) {
            const force = ((MOUSE_RADIUS - d) / MOUSE_RADIUS) * (repel ? 0.35 : -0.15)
            p.vx += (dx / d) * force
            p.vy += (dy / d) * force
          }
        }
        // Movimiento propio: la dirección de deriva gira un poco al azar (trayectorias curvas,
        // no líneas rectas) y la velocidad se acerca a esa deriva. Tras el empuje del mouse,
        // esto las devuelve a su paseo en vez de frenarlas.
        p.angle += (Math.random() - 0.5) * WANDER
        p.vx += (Math.cos(p.angle) * p.speed - p.vx) * RETURN
        p.vy += (Math.sin(p.angle) * p.speed - p.vy) * RETURN
        p.x += p.vx
        p.y += p.vy
        // Rebote en los bordes (también se refleja la deriva para que no vuelva a chocar).
        if (p.x < 0 || p.x > width) {
          p.vx *= -1
          p.angle = Math.PI - p.angle
        }
        if (p.y < 0 || p.y > height) {
          p.vy *= -1
          p.angle = -p.angle
        }
        p.x = Math.max(0, Math.min(width, p.x))
        p.y = Math.max(0, Math.min(height, p.y))
      }
    }

    const draw = () => {
      ctx.clearRect(0, 0, width, height)

      // Líneas entre partículas cercanas, agrupadas por color y nivel de opacidad: un solo trazo
      // por grupo (antes, uno por línea).
      ctx.lineWidth = 1
      const groups = Array.from({ length: 3 * ALPHA_LEVELS }, () => [])
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i]
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j]
          const dx = a.x - b.x
          const dy = a.y - b.y
          if (Math.abs(dx) > LINK || Math.abs(dy) > LINK) continue
          const d = Math.hypot(dx, dy)
          if (d > LINK) continue
          const level = Math.min(ALPHA_LEVELS - 1, Math.floor((1 - d / LINK) * ALPHA_LEVELS))
          groups[a.c * ALPHA_LEVELS + level].push(a.x, a.y, b.x, b.y)
        }
      }
      groups.forEach((g, k) => {
        if (!g.length) return
        ctx.globalAlpha = (((k % ALPHA_LEVELS) + 0.5) / ALPHA_LEVELS) * 0.35 * intensity
        ctx.strokeStyle = colors[Math.floor(k / ALPHA_LEVELS)]
        ctx.beginPath()
        for (let i = 0; i < g.length; i += 4) {
          ctx.moveTo(g[i], g[i + 1])
          ctx.lineTo(g[i + 2], g[i + 3])
        }
        ctx.stroke()
      })

      // Líneas hacia el cursor.
      if (mouse.active) {
        for (const p of particles) {
          const d = Math.hypot(p.x - mouse.x, p.y - mouse.y)
          if (d > MOUSE_RADIUS * 1.3) continue
          ctx.globalAlpha = (1 - d / (MOUSE_RADIUS * 1.3)) * 0.55 * intensity
          ctx.strokeStyle = colors[p.c]
          ctx.beginPath()
          ctx.moveTo(p.x, p.y)
          ctx.lineTo(mouse.x, mouse.y)
          ctx.stroke()
        }
      }

      // Partículas.
      for (const p of particles) {
        ctx.globalAlpha = 0.85 * intensity
        ctx.fillStyle = colors[p.c]
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }

    // A ~30 cuadros por segundo: entre dibujo y dibujo se mueve los pasos que tocan (máx. 4,
    // p. ej. al volver de otra pestaña), así la velocidad no cambia.
    let last = 0
    let pending = 0
    const loop = (t) => {
      frame = requestAnimationFrame(loop)
      if (!last) last = t
      if (t - last < FRAME_MS) return
      pending = Math.min(pending + (t - last), 4 * STEP_MS)
      last = t
      for (; pending >= STEP_MS; pending -= STEP_MS) step()
      draw()
    }
    const start = () => {
      cancelAnimationFrame(frame)
      last = 0
      if (reduceMotion.matches || document.hidden) draw()
      else frame = requestAnimationFrame(loop)
    }

    const onMove = (e) => {
      mouse.x = e.clientX
      mouse.y = e.clientY
      mouse.active = true
    }
    const onLeave = () => {
      mouse.active = false
    }
    // Con el dedo no hay "cursor" que se quede: al levantarlo (o si el navegador convierte el
    // gesto en scroll, pointercancel) las partículas dejan de apartarse de ese punto.
    const onUp = (e) => {
      if (e.pointerType !== 'mouse') mouse.active = false
    }
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(frame) : start())
    const onTheme = () => {
      colors = readColors()
      if (reduceMotion.matches) draw()
    }
    const onResize = () => {
      resize()
      if (reduceMotion.matches) draw()
    }

    resize()
    start()
    window.addEventListener('resize', onResize)
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onMove, { passive: true }) // un toque también las empuja
    window.addEventListener('pointerup', onUp, { passive: true })
    window.addEventListener('pointercancel', onUp, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)
    document.addEventListener('visibilitychange', onVisibility)
    darkMode.addEventListener('change', onTheme)
    window.addEventListener(THEME_CHANGED, onTheme)
    reduceMotion.addEventListener('change', start)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      document.removeEventListener('visibilitychange', onVisibility)
      darkMode.removeEventListener('change', onTheme)
      window.removeEventListener(THEME_CHANGED, onTheme)
      reduceMotion.removeEventListener('change', start)
    }
  }, [density, intensity, repel])

  return <canvas ref={ref} className={`particles ${className}`} aria-hidden="true" />
}
