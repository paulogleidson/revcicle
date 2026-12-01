// Formata "2026-07-20" → "20/07/2026" sem passar por Date (evita drift
// de timezone que `new Date('2026-07-20')` causa).
export function formatarData(iso) {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

// "2026-07-20" → "20/07"
export function formatarDiaMes(iso) {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

// "2026-07-20" → número de dias desde a época, para posicionar em escala de tempo.
export function isoParaDias(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86400000
}

// Data local de hoje em ISO "YYYY-MM-DD" (sem UTC).
export function hojeIsoLocal() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// Data/hora vinda do backend (TIMESTAMP do Postgres em UTC, sem fuso no ISO)
// → "agora", "há 5 min", "há 3 h", "ontem" ou "dd/mm/aaaa".
export function formatarQuando(isoDataHora, agora = new Date()) {
  const temFuso = /([zZ]|[+-]\d\d:?\d\d)$/.test(isoDataHora)
  const data = new Date(temFuso ? isoDataHora : `${isoDataHora}Z`)
  const minutos = Math.floor((agora - data) / 60000)
  if (minutos < 1) return 'agora'
  if (minutos < 60) return `há ${minutos} min`
  const horas = Math.floor(minutos / 60)
  if (horas < 24) return `há ${horas} h`
  if (horas < 48) return 'ontem'
  return data.toLocaleDateString('pt-BR')
}
