// Guarda a tela atual no hash da URL (ex.: #/comunidade/5) para o F5 não
// voltar ao início. Usa replaceState: não cria entradas no histórico, então
// o botão "voltar" do navegador continua como antes.
//
// Só lemos hashes que começam com "#/": o Supabase usa o hash para outras
// coisas (#access_token=... no link de redefinir senha) e não podemos
// confundir as duas.

export function lerRota() {
  const hash = window.location.hash
  if (!hash.startsWith('#/')) return []
  return hash
    .slice(2)
    .split('/')
    .filter(Boolean)
    .map((parte) => decodeURIComponent(parte))
}

export function gravarRota(partes) {
  const novo = partes.length
    ? '#/' + partes.map((parte) => encodeURIComponent(String(parte))).join('/')
    : ''
  const atual = window.location.hash === '#' ? '' : window.location.hash
  if (atual === novo) return
  const { pathname, search } = window.location
  window.history.replaceState(window.history.state, '', pathname + search + novo)
}
