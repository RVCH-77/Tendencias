// Error de la aplicación con código HTTP. Los servicios lo lanzan cuando algo no se puede hacer
// por una razón conocida (datos inválidos, sin permiso, no existe…). Quien lo atrapa decide
// cómo mostrarlo: app.js lo convierte en respuesta JSON y la CLI imprime el mensaje.
//
//   throw new AppError(404, 'No existe el usuario "ana"')
//   throw new AppError(429, 'Demasiados intentos', { retryAfter: 60 })   // datos extra en la respuesta

export class AppError extends Error {
  constructor(status, message, extra = {}) {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.extra = extra
  }
}

export const badRequest = (message) => new AppError(400, message)
export const unauthorized = (message) => new AppError(401, message)
export const forbidden = (message) => new AppError(403, message)
export const notFound = (message) => new AppError(404, message)
export const conflict = (message) => new AppError(409, message)
