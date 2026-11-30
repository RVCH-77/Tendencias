// Categorías de las tendencias (alcances 2.3 y 2.7). Catálogo fijo + clasificador por reglas:
// cada categoría tiene palabras clave; gana la que más coincide con el nombre del tema (vale 2) y
// con la nota que lo explica (vale 1). Sin coincidencias → "otros". Un administrador puede
// corregir la categoría de un tema (tabla topic_categories); la corrección manda sobre la regla.
// Lo comparten la página y el servidor (sin dependencias).
//
// gtCat: categoría equivalente de Google Trends (para "Comparar términos"); 0 = todas.

export const CATEGORIES = [
  { id: 'deportes', label: 'Deportes', icon: 'target', gtCat: 20 },
  { id: 'entretenimiento', label: 'Cine, series y famosos', icon: 'eye', gtCat: 3 },
  { id: 'musica', label: 'Música', icon: 'music', gtCat: 35 },
  { id: 'politica', label: 'Política y gobierno', icon: 'users', gtCat: 396 },
  { id: 'economia', label: 'Economía y dinero', icon: 'trending', gtCat: 7 },
  { id: 'compras', label: 'Compras y ofertas', icon: 'star', gtCat: 18 },
  { id: 'tecnologia', label: 'Tecnología', icon: 'monitor', gtCat: 5 },
  { id: 'videojuegos', label: 'Videojuegos', icon: 'flask', gtCat: 8 },
  { id: 'salud', label: 'Salud', icon: 'plus', gtCat: 45 },
  { id: 'clima', label: 'Clima y desastres', icon: 'sun', gtCat: 16 },
  { id: 'seguridad', label: 'Seguridad y justicia', icon: 'lock', gtCat: 19 },
  { id: 'educacion', label: 'Educación y ciencia', icon: 'layers', gtCat: 174 },
  { id: 'autos', label: 'Autos y transporte', icon: 'compare', gtCat: 47 },
  { id: 'viajes', label: 'Viajes', icon: 'pin', gtCat: 67 },
  { id: 'comida', label: 'Comida y bebida', icon: 'flame', gtCat: 71 },
  { id: 'sociedad', label: 'Sociedad y festividades', icon: 'clock', gtCat: 14 },
  { id: 'otros', label: 'Otros', icon: 'info', gtCat: 0 },
]
export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]))
export const isCategory = (id) => Object.hasOwn(CATEGORY_BY_ID, id)
export const categoryLabel = (id) => CATEGORY_BY_ID[id]?.label ?? CATEGORY_BY_ID.otros.label

// Categorías de Google Trends que se pueden elegir en "Comparar términos".
export const GT_CATEGORIES = [
  { value: 0, label: 'Todas las categorías' },
  ...CATEGORIES.filter((c) => c.gtCat).map((c) => ({ value: c.gtCat, label: c.label })),
]
export const isGtCategory = (n) => GT_CATEGORIES.some((c) => c.value === n)

// Palabras clave (sin acentos, en minúsculas; pueden ser frases). Coinciden como palabra completa.
const KEYWORDS = {
  deportes: [
    'mls', 'posiciones', 'tabla general', 'alineaciones', 'donde ver', 'a que hora juega', 'al nassr', 'barca', 'napoli', 'roma', 'javier aguirre', 'vasco aguirre', 'seleccion',
    'futbol', 'liga mx', 'liguilla', 'jornada', 'champions', 'champions league', 'europa league', 'concachampions', 'leagues cup',
    'mundial', 'seleccion mexicana', 'gol', 'goles', 'clasico', 'copa', 'copa mx', 'torneo', 'semifinal', 'cuartos de final',
    'america', 'club america', 'chivas', 'guadalajara', 'cruz azul', 'pumas', 'tigres', 'rayados', 'monterrey', 'toluca', 'pachuca',
    'santos', 'santos laguna', 'leon', 'atlas', 'necaxa', 'puebla', 'queretaro', 'mazatlan', 'juarez', 'tijuana', 'xolos', 'atletico san luis',
    'real madrid', 'barcelona', 'atletico madrid', 'liverpool', 'manchester united', 'manchester city', 'arsenal', 'chelsea', 'psg', 'bayern',
    'juventus', 'milan', 'messi', 'cristiano', 'mbappe', 'haaland', 'raul jimenez', 'memo ochoa',
    'nhl', 'nfl', 'super bowl', 'nba', 'mlb', 'okc', 'thunder', 'trail blazers', 'rockets', 'warriors', 'bucks', 'bulls', 'spurs', 'celtics', 'knicks', 'heat', 'mavericks', 'nuggets', 'clippers', 'suns', 'commanders', 'giants', 'eagles', 'patriots', 'serie mundial', 'beisbol', 'dodgers', 'yankees', 'lakers', 'chiefs', 'cowboys', 'steelers', 'packers', '49ers',
    'f1', 'formula 1', 'gran premio', 'checo', 'checo perez', 'verstappen', 'nascar', 'box', 'boxeo', 'canelo', 'ufc', 'wwe', 'lucha libre', 'cmll',
    'tenis', 'golf', 'olimpicos', 'juegos olimpicos', 'maraton', 'ciclismo', 'nadal', 'alcaraz', 'djokovic',
  ],
  entretenimiento: [
    'la granja vip', 'la granja', 'vix', 'telemundo', 'univision', 'podcast',
    'pelicula', 'peliculas', 'serie', 'series', 'netflix', 'disney', 'disney plus', 'hbo', 'prime video', 'temporada', 'trailer', 'estreno',
    'actor', 'actriz', 'oscar', 'oscares', 'emmy', 'globos de oro', 'la casa de los famosos', 'reality', 'telenovela', 'novela', 'anime',
    'marvel', 'star wars', 'cine', 'cinepolis', 'cinemex', 'taquilla', 'famosos', 'influencer', 'youtuber', 'streamer', 'tv azteca', 'televisa',
    'stranger things', 'squid game', 'el juego del calamar', 'miss universo', 'premios',
  ],
  musica: [
    'concierto', 'conciertos', 'gira', 'tour', 'album', 'cancion', 'canciones', 'disco', 'festival', 'banda', 'cantante', 'rapero',
    'bad bunny', 'peso pluma', 'taylor swift', 'shakira', 'karol g', 'natanael cano', 'junior h', 'fuerza regida', 'grupo firme', 'luis miguel',
    'carin leon', 'christian nodal', 'belinda', 'kenia os', 'danna', 'the weeknd', 'coldplay', 'metallica', 'bts', 'blackpink', 'rosalia', 'feid',
    'grammy', 'latin grammy', 'premios lo nuestro', 'vive latino', 'corona capital', 'tecate', 'axe ceremonia', 'ticketmaster', 'spotify', 'boletos',
  ],
  politica: [
    'bolsonaro', 'petro', 'milei', 'maduro', 'putin', 'xi jinping', 'marco rubio',
    'sheinbaum', 'claudia sheinbaum', 'amlo', 'lopez obrador', 'presidenta', 'presidente', 'gobierno', 'senado', 'senador', 'diputados', 'diputado',
    'congreso', 'reforma', 'reforma judicial', 'elecciones', 'eleccion', 'ine', 'morena', 'pri', 'movimiento ciudadano', 'trump', 'biden',
    'gobernador', 'gobernadora', 'alcalde', 'alcaldesa', 'secretario', 'secretaria', 'ley', 'iniciativa', 'suprema corte', 'scjn', 'mananera',
    'embajada', 'embajador', 'aranceles', 'migrantes', 'migracion', 'deportaciones', 'casa blanca', 'onu', 'otan', 'guerra', 'ucrania', 'israel', 'gaza',
  ],
  economia: [
    'dolar', 'precio del dolar', 'peso mexicano', 'tipo de cambio', 'banxico', 'inflacion', 'aguinaldo', 'sat', 'impuestos', 'declaracion anual',
    'bolsa', 'bmv', 'bitcoin', 'criptomonedas', 'salario minimo', 'pension', 'pensiones', 'afore', 'afores', 'pension bienestar', 'beca', 'bienestar',
    'credito', 'infonavit', 'fovissste', 'banco', 'bbva', 'banorte', 'santander', 'banamex', 'mercado pago', 'gasolina',
    'acciones', 'nvidia', 'tasa de interes', 'pib', 'economia', 'empleo', 'despidos', 'quincena', 'nomina', 'loteria nacional',
  ],
  compras: [
    'buen fin', 'hot sale', 'black friday', 'cyber monday', 'prime day', 'oferta', 'ofertas', 'descuento', 'descuentos', 'promocion', 'promociones',
    'cupon', 'amazon', 'mercado libre', 'shein', 'temu', 'walmart', 'coppel', 'elektra', 'soriana', 'costco', 'sams', 'bodega aurrera', 'chedraui',
    'palacio de hierro', 'sears', 'suburbia', 'home depot', 'tienda', 'tiendas', 'rebajas', 'venta nocturna',
  ],
  tecnologia: [
    'iphone', 'apple', 'ios', 'samsung', 'galaxy', 'android', 'xiaomi', 'motorola', 'huawei', 'whatsapp', 'google', 'gmail', 'youtube', 'chatgpt',
    'openai', 'inteligencia artificial', 'gemini', 'claude', 'windows', 'microsoft', 'instagram', 'facebook', 'tiktok', 'twitter', 'telegram',
    'internet', 'caida', 'se cayo', 'falla', 'telcel', 'att', 'movistar', 'telmex', 'izzi', 'totalplay', 'starlink', 'elon musk', 'celular', 'laptop',
    'smartwatch', 'airpods', 'app', 'aplicacion', 'actualizacion', 'hackeo', 'ciberataque',
  ],
  videojuegos: [
    'gta', 'gta 6', 'gta vi', 'playstation', 'ps5', 'ps4', 'xbox', 'nintendo', 'nintendo switch', 'switch 2', 'fortnite', 'minecraft', 'call of duty',
    'free fire', 'roblox', 'pokemon', 'steam', 'videojuego', 'videojuegos', 'gamer', 'league of legends', 'valorant', 'fifa', 'ea sports fc',
    'the game awards', 'zelda', 'clash royale', 'brawl stars',
  ],
  salud: [
    'salud', 'imss', 'issste', 'imss bienestar', 'vacuna', 'vacunas', 'vacunacion', 'covid', 'influenza', 'dengue', 'virus', 'sarampion', 'gripe',
    'sintomas', 'hospital', 'enfermedad', 'cancer', 'diabetes', 'medicamento', 'medicamentos', 'cofepris', 'ssa', 'epidemia', 'brote', 'contagios',
    'nutricion', 'ejercicio', 'dieta', 'salud mental', 'ozempic',
  ],
  clima: [
    'clima', 'lluvia', 'lluvias', 'huracan', 'tormenta', 'tormenta tropical', 'ciclon', 'frente frio', 'sismo', 'temblor', 'ssn', 'sismologico',
    'alerta sismica', 'onda de calor', 'calor', 'nevada', 'granizo', 'conagua', 'smn', 'pronostico', 'inundacion', 'inundaciones', 'volcan',
    'popocatepetl', 'ceniza', 'incendio forestal', 'weather', 'temperatura', 'heladas',
  ],
  seguridad: [
    'crimen', 'crimenes', 'delincuencia', 'violencia',
    'detenido', 'detienen', 'asesinato', 'asesinan', 'balacera', 'ataque', 'ataque armado', 'policia', 'fiscalia', 'homicidio', 'secuestro',
    'desaparecido', 'desaparecida', 'cartel', 'narco', 'robo', 'asalto', 'accidente', 'choque', 'volcadura', 'incendio', 'explosion', 'feminicidio',
    'sentencia', 'juicio', 'carcel', 'prision', 'extradicion', 'operativo', 'guardia nacional', 'sedena', 'marina', 'amber', 'alerta amber',
  ],
  educacion: [
    'sep', 'unam', 'ipn', 'uam', 'escuela', 'escuelas', 'clases', 'calendario escolar', 'regreso a clases', 'suspension de clases', 'beca benito juarez',
    'beca rita cetina', 'examen', 'comipems', 'universidad', 'maestros', 'cnte', 'snte', 'nasa', 'eclipse', 'cometa',
    'luna llena', 'superluna', 'lluvia de estrellas', 'asteroide', 'ciencia', 'investigadores', 'descubren', 'dinosaurio',
  ],
  autos: [
    'multa', 'multas', 'fotomulta', 'fotocivicas',
    'auto', 'autos', 'coche', 'carro', 'camioneta', 'nissan', 'toyota', 'tesla', 'volkswagen', 'chevrolet', 'ford', 'honda', 'mazda', 'kia', 'byd',
    'verificacion', 'hoy no circula', 'placas', 'licencia de conducir', 'tenencia', 'refrendo', 'metro', 'metrobus', 'tren maya', 'tren', 'trolebus',
    'carretera', 'autopista', 'caseta', 'uber', 'didi',
  ],
  viajes: [
    'vuelo', 'vuelos', 'aeropuerto', 'aifa', 'aicm', 'aeromexico', 'volaris', 'viva aerobus', 'viaje', 'viajes', 'turismo', 'playa', 'cancun',
    'puerto vallarta', 'los cabos', 'pasaporte', 'visa', 'visa americana', 'hotel', 'hoteles', 'vacaciones', 'pueblos magicos',
  ],
  comida: [
    'receta', 'recetas', 'restaurante', 'restaurantes', 'mcdonalds', 'starbucks', 'oxxo', 'burger king', 'kfc', 'dominos', 'comida', 'rosca de reyes',
    'pan de muerto', 'tamales', 'pozole', 'tacos', 'bebida', 'cerveza', 'tequila', 'mezcal', 'cafe', 'chocolate', 'michelin',
  ],
  sociedad: [
    'catrina', 'ofrenda', 'altar de muertos',
    'dia de muertos', 'navidad', 'nochebuena', 'ano nuevo', 'halloween', 'posadas', 'puente', 'dias festivos', 'dia festivo', 'virgen de guadalupe',
    'papa leon', 'iglesia', 'semana santa', 'horario de invierno', 'horario de verano', 'cambio de horario', 'dia de la madre', 'dia del padre',
    'dia del nino', 'san valentin', 'independencia', 'grito', 'revolucion mexicana', 'desfile', 'loteria', 'sorteo', 'melate', 'chispazo', 'horoscopo',
    'signos', 'luto', 'murio', 'fallece', 'fallecio', 'muere', 'funeral', 'boda', 'cumpleanos',
  ],
}

// Orden para desempatar: la primera gana.
const PRIORITY = CATEGORIES.map((c) => c.id)

export const normalizeText = (s) =>
  ` ${String(s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `

// Fechas sueltas ("13 de noviembre") suelen ser efemérides o días festivos.
const DATE_RE = /^\s*\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/
// Google publica los partidos como "equipo - equipo" o "equipo vs equipo".
const MATCH_RE = /\S\s+(-|–|vs\.?|v|contra)\s+\S/i

const matchesIn = (text, words) => words.filter((w) => text.includes(` ${w} `))

/**
 * Categoría de un tema por reglas.
 * → { category, score, matched: ['liga mx', …] }  (matched: por qué, para mostrarlo)
 */
export function classifyTopic(title, context = '') {
  const t = normalizeText(title)
  const c = normalizeText(context)
  const scores = {}
  const why = {}
  for (const [id, words] of Object.entries(KEYWORDS)) {
    const inTitle = matchesIn(t, words)
    const inContext = matchesIn(c, words)
    const score = inTitle.length * 2 + inContext.length
    if (score) {
      scores[id] = score
      why[id] = [...new Set([...inTitle, ...inContext])]
    }
  }
  if (MATCH_RE.test(String(title ?? ''))) {
    scores.deportes = (scores.deportes ?? 0) + 3
    why.deportes = ['partido', ...(why.deportes ?? [])]
  }
  if (DATE_RE.test(t)) {
    scores.sociedad = (scores.sociedad ?? 0) + 2
    why.sociedad = ['fecha', ...(why.sociedad ?? [])]
  }
  let best = null
  for (const id of PRIORITY) if (scores[id] && (!best || scores[id] > scores[best])) best = id
  return best ? { category: best, score: scores[best], matched: why[best].slice(0, 4) } : { category: 'otros', score: 0, matched: [] }
}

// Con correcciones manuales: overrides = Map/objeto topicKey → categoría.
export function categoryOf({ key, title, context }, overrides) {
  const manual = overrides instanceof Map ? overrides.get(key) : overrides?.[key]
  if (manual && isCategory(manual)) return { category: manual, score: null, matched: [], manual: true }
  return { ...classifyTopic(title, context), manual: false }
}
