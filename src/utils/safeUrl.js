// Enlaces que vienen de fuentes externas (RSS de Google, Reddit, noticias): solo http(s). Un
// "javascript:" o "data:" en un feed alterado no debe llegar a un <a href>. Lo usan la página y el
// servidor (historial por estado), así que no depende del navegador.
export const safeUrl = (raw) => {
  const url = String(raw ?? '').trim()
  return /^https?:\/\//i.test(url) ? url : ''
}
