// Conversión de valores de la base a JavaScript, igual para SQL Server y MySQL.

export const guid = (value) => (value == null ? null : String(value).toLowerCase()) // SQL Server los da en mayúsculas
export const num = (value) => (value == null ? null : Number(value)) // BIGINT/INT pueden llegar como texto
