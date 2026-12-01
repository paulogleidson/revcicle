import { useEffect, useState } from 'react'
import Button from '../components/Button'
import Card from '../components/Card'
import ConfirmModal from '../components/ConfirmModal'
import Input from '../components/Input'
import { apiDelete, apiGet, apiPost, apiPut } from '../lib/api'
import { formatarQuando } from '../lib/dates'

const LIMITE_FEED = 20
const MAX_POST = 1000
const MAX_COMENTARIO = 500

function mensagemDeErroApelido(e) {
  if (e.status === 409) return 'Esse apelido já está em uso. Tente outro.'
  if (e.status === 422) {
    return 'Use de 3 a 30 caracteres: letras, números, espaço, ponto, hífen ou _.'
  }
  return e.message
}

function AreaDeTexto({ value, onChange, max, placeholder, linhas = 3 }) {
  return (
    <div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={max}
        rows={linhas}
        placeholder={placeholder}
        className="block w-full rounded-lg bg-app-raised border border-app-line text-app-fg placeholder:text-app-muted px-3 py-2 text-sm leading-relaxed resize-y focus:outline-none focus:border-app-muted transition"
      />
      <span className="block text-right text-xs text-app-muted mt-1 tabular-nums">
        {value.length}/{max}
      </span>
    </div>
  )
}

function BotaoAutor({ autor, onAbrirUsuario }) {
  return (
    <button
      type="button"
      onClick={() => onAbrirUsuario(autor.usuario_id)}
      className="font-medium text-app-fg hover:underline"
    >
      {autor.apelido}
    </button>
  )
}

function BotaoTexto({ children, perigo = false, ...rest }) {
  return (
    <button
      type="button"
      {...rest}
      className={`text-sm underline disabled:opacity-50 ${
        perigo
          ? 'text-status-atrasado-fg hover:brightness-110'
          : 'text-app-muted hover:text-app-fg'
      }`}
    >
      {children}
    </button>
  )
}

function Voltar({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-sm text-app-muted hover:text-app-fg"
    >
      ‹ Voltar ao feed
    </button>
  )
}

// --- Perfil (apelido) -------------------------------------------------------

function FormApelido({ atual, onSalvo, onCancelar }) {
  const [apelido, setApelido] = useState(atual ?? '')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState(null)

  async function salvar(e) {
    e.preventDefault()
    setSalvando(true)
    setErro(null)
    try {
      onSalvo(await apiPut('/comunidade/perfil', { apelido }))
    } catch (e) {
      setErro(mensagemDeErroApelido(e))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form onSubmit={salvar} className="space-y-3">
      <Input
        type="text"
        placeholder="Seu apelido"
        value={apelido}
        onChange={(e) => setApelido(e.target.value)}
        minLength={3}
        maxLength={30}
        required
        hint="É assim que os outros vão te ver. Seu e-mail nunca aparece."
        error={erro}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={salvando}>
          {salvando ? 'Salvando…' : atual ? 'Salvar apelido' : 'Entrar na comunidade'}
        </Button>
        {onCancelar && (
          <Button type="button" variante="secundario" onClick={onCancelar}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  )
}

// --- Feed -------------------------------------------------------------------

function NovoPost({ onPublicado }) {
  const [texto, setTexto] = useState('')
  const [publicando, setPublicando] = useState(false)
  const [erro, setErro] = useState(null)

  async function publicar(e) {
    e.preventDefault()
    setPublicando(true)
    setErro(null)
    try {
      onPublicado(await apiPost('/comunidade/posts', { texto }))
      setTexto('')
    } catch (e) {
      setErro(e.message)
    } finally {
      setPublicando(false)
    }
  }

  return (
    <Card>
      <form onSubmit={publicar} className="space-y-2">
        <AreaDeTexto
          value={texto}
          onChange={setTexto}
          max={MAX_POST}
          placeholder="Compartilhe uma dúvida, uma dica ou como está indo nos estudos…"
        />
        {erro && <p className="text-sm text-status-atrasado-fg">{erro}</p>}
        <Button type="submit" disabled={publicando || !texto.trim()}>
          {publicando ? 'Publicando…' : 'Publicar'}
        </Button>
      </form>
    </Card>
  )
}

function CardPost({ post, onAbrirPost, onAbrirUsuario, onApagar }) {
  const n = post.total_comentarios
  return (
    <Card className="space-y-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <BotaoAutor autor={post.autor} onAbrirUsuario={onAbrirUsuario} />
        <span className="text-xs text-app-muted shrink-0">
          {formatarQuando(post.criado_em)}
        </span>
      </div>
      <p className="text-sm text-app-fg leading-relaxed whitespace-pre-wrap break-words">
        {post.texto}
      </p>
      <div className="flex items-center gap-4 pt-1">
        <BotaoTexto onClick={() => onAbrirPost(post.id)}>
          {n === 0 ? 'Comentar' : n === 1 ? '1 comentário' : `${n} comentários`}
        </BotaoTexto>
        {post.meu && (
          <BotaoTexto perigo onClick={() => onApagar(post)}>
            Apagar
          </BotaoTexto>
        )}
      </div>
    </Card>
  )
}

function Feed({ perfil, onAbrirPost, onAbrirUsuario }) {
  const [posts, setPosts] = useState(null)
  const [temMais, setTemMais] = useState(false)
  const [carregandoMais, setCarregandoMais] = useState(false)
  const [erro, setErro] = useState(null)
  const [alvo, setAlvo] = useState(null)
  const [apagando, setApagando] = useState(false)

  async function carregar(antesDe) {
    const params = new URLSearchParams({ limite: LIMITE_FEED })
    if (antesDe) params.set('antes_de', antesDe)
    const pagina = await apiGet(`/comunidade/posts?${params}`)
    setTemMais(pagina.length === LIMITE_FEED)
    return pagina
  }

  useEffect(() => {
    carregar()
      .then(setPosts)
      .catch((e) => {
        setErro(e.message)
        setPosts([])
      })
  }, [])

  async function carregarMais() {
    setCarregandoMais(true)
    try {
      const pagina = await carregar(posts[posts.length - 1].id)
      setPosts((atuais) => [...atuais, ...pagina])
    } catch (e) {
      setErro(e.message)
    } finally {
      setCarregandoMais(false)
    }
  }

  async function confirmarApagar() {
    setApagando(true)
    setErro(null)
    try {
      await apiDelete(`/comunidade/posts/${alvo.id}`)
      setPosts((atuais) => atuais.filter((p) => p.id !== alvo.id))
      setAlvo(null)
    } catch (e) {
      setErro(`Falha ao apagar: ${e.message}`)
    } finally {
      setApagando(false)
    }
  }

  return (
    <div className="space-y-3">
      {perfil && (
        <NovoPost onPublicado={(post) => setPosts((atuais) => [post, ...(atuais ?? [])])} />
      )}

      {erro && <p className="text-sm text-status-atrasado-fg">{erro}</p>}
      {posts === null && <p className="text-app-muted">Carregando…</p>}

      {posts !== null && posts.length === 0 && !erro && (
        <Card className="p-6 sm:p-8 text-center">
          <p className="text-app-fg font-medium">Nenhum post ainda</p>
          <p className="text-sm text-app-muted mt-1">
            {perfil ? 'Seja a primeira pessoa a postar.' : 'Escolha um apelido para começar a conversa.'}
          </p>
        </Card>
      )}

      {posts !== null && posts.length > 0 && (
        <ul className="space-y-3">
          {posts.map((p) => (
            <li key={p.id}>
              <CardPost
                post={p}
                onAbrirPost={onAbrirPost}
                onAbrirUsuario={onAbrirUsuario}
                onApagar={setAlvo}
              />
            </li>
          ))}
        </ul>
      )}

      {temMais && (
        <div className="text-center">
          <Button variante="secundario" onClick={carregarMais} disabled={carregandoMais}>
            {carregandoMais ? 'Carregando…' : 'Carregar mais'}
          </Button>
        </div>
      )}

      <ConfirmModal
        aberto={alvo !== null}
        titulo="Apagar post?"
        mensagem="O post e todos os comentários dele vão ser removidos. Essa ação não tem volta."
        textoConfirmar="Apagar"
        destrutivo
        confirmando={apagando}
        onConfirmar={confirmarApagar}
        onCancelar={() => setAlvo(null)}
      />
    </div>
  )
}

// --- Detalhe do post --------------------------------------------------------

function DetalhePost({ id, perfil, onVoltar, onAbrirUsuario }) {
  const [post, setPost] = useState(null)
  const [erro, setErro] = useState(null)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  // { tipo: 'post' } ou { tipo: 'comentario', id }
  const [alvo, setAlvo] = useState(null)
  const [apagando, setApagando] = useState(false)

  useEffect(() => {
    apiGet(`/comunidade/posts/${id}`)
      .then(setPost)
      .catch((e) => setErro(e.status === 404 ? 'Esse post não existe mais.' : e.message))
  }, [id])

  async function comentar(e) {
    e.preventDefault()
    setEnviando(true)
    setErro(null)
    try {
      const novo = await apiPost(`/comunidade/posts/${id}/comentarios`, { texto })
      setPost((p) => ({
        ...p,
        comentarios: [...p.comentarios, novo],
        total_comentarios: p.total_comentarios + 1,
      }))
      setTexto('')
    } catch (e) {
      setErro(e.message)
    } finally {
      setEnviando(false)
    }
  }

  async function confirmarApagar() {
    setApagando(true)
    setErro(null)
    try {
      if (alvo.tipo === 'post') {
        await apiDelete(`/comunidade/posts/${id}`)
        onVoltar()
        return
      }
      await apiDelete(`/comunidade/comentarios/${alvo.id}`)
      setPost((p) => ({
        ...p,
        comentarios: p.comentarios.filter((c) => c.id !== alvo.id),
        total_comentarios: p.total_comentarios - 1,
      }))
      setAlvo(null)
    } catch (e) {
      setErro(`Falha ao apagar: ${e.message}`)
    } finally {
      setApagando(false)
    }
  }

  return (
    <div className="space-y-3">
      <Voltar onClick={onVoltar} />

      {erro && <p className="text-sm text-status-atrasado-fg">{erro}</p>}
      {!post && !erro && <p className="text-app-muted">Carregando…</p>}

      {post && (
        <>
          <Card className="space-y-2">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <BotaoAutor autor={post.autor} onAbrirUsuario={onAbrirUsuario} />
              <span className="text-xs text-app-muted shrink-0">
                {formatarQuando(post.criado_em)}
              </span>
            </div>
            <p className="text-app-fg leading-relaxed whitespace-pre-wrap break-words">
              {post.texto}
            </p>
            {post.meu && (
              <div className="pt-1">
                <BotaoTexto perigo onClick={() => setAlvo({ tipo: 'post' })}>
                  Apagar post
                </BotaoTexto>
              </div>
            )}
          </Card>

          <section className="space-y-2">
            <h2 className="text-base font-medium text-app-fg">
              Comentários{' '}
              <span className="text-xs text-app-muted font-normal">
                {post.total_comentarios}
              </span>
            </h2>

            {post.comentarios.length === 0 && (
              <p className="text-sm text-app-muted">Ninguém comentou ainda.</p>
            )}

            <ul className="space-y-2">
              {post.comentarios.map((c) => (
                <li key={c.id}>
                  <Card padding={false} className="px-4 py-3 space-y-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <BotaoAutor autor={c.autor} onAbrirUsuario={onAbrirUsuario} />
                      <span className="text-xs text-app-muted shrink-0">
                        {formatarQuando(c.criado_em)}
                      </span>
                    </div>
                    <p className="text-sm text-app-fg leading-relaxed whitespace-pre-wrap break-words">
                      {c.texto}
                    </p>
                    {c.meu && (
                      <BotaoTexto perigo onClick={() => setAlvo({ tipo: 'comentario', id: c.id })}>
                        Apagar
                      </BotaoTexto>
                    )}
                  </Card>
                </li>
              ))}
            </ul>

            {perfil ? (
              <form onSubmit={comentar} className="space-y-2 pt-1">
                <AreaDeTexto
                  value={texto}
                  onChange={setTexto}
                  max={MAX_COMENTARIO}
                  linhas={2}
                  placeholder="Escreva um comentário…"
                />
                <Button type="submit" disabled={enviando || !texto.trim()}>
                  {enviando ? 'Enviando…' : 'Comentar'}
                </Button>
              </form>
            ) : (
              <p className="text-sm text-app-muted">
                Escolha um apelido no feed para poder comentar.
              </p>
            )}
          </section>
        </>
      )}

      <ConfirmModal
        aberto={alvo !== null}
        titulo={alvo?.tipo === 'post' ? 'Apagar post?' : 'Apagar comentário?'}
        mensagem={
          alvo?.tipo === 'post'
            ? 'O post e todos os comentários dele vão ser removidos. Essa ação não tem volta.'
            : 'Essa ação não tem volta.'
        }
        textoConfirmar="Apagar"
        destrutivo
        confirmando={apagando}
        onConfirmar={confirmarApagar}
        onCancelar={() => setAlvo(null)}
      />
    </div>
  )
}

// --- Perfil público ---------------------------------------------------------

function PerfilPublico({ id, onVoltar }) {
  const [perfil, setPerfil] = useState(null)
  const [erro, setErro] = useState(null)

  useEffect(() => {
    apiGet(`/comunidade/usuarios/${id}`)
      .then(setPerfil)
      .catch((e) => setErro(e.status === 404 ? 'Perfil não encontrado.' : e.message))
  }, [id])

  return (
    <div className="space-y-3">
      <Voltar onClick={onVoltar} />
      {erro && <p className="text-sm text-status-atrasado-fg">{erro}</p>}
      {!perfil && !erro && <p className="text-app-muted">Carregando…</p>}

      {perfil && (
        <Card className="space-y-4">
          <div>
            <h2 className="text-lg font-medium text-app-fg">{perfil.apelido}</h2>
            <p className="text-sm text-app-muted">
              Na comunidade desde{' '}
              {new Date(`${perfil.membro_desde}Z`).toLocaleDateString('pt-BR', {
                month: 'long',
                year: 'numeric',
              })}{' '}
              · {perfil.total_posts} {perfil.total_posts === 1 ? 'post' : 'posts'}
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-app-fg">Disciplinas em comum com você</h3>
            {perfil.disciplinas_em_comum.length === 0 ? (
              <p className="text-sm text-app-muted">
                Nenhuma por enquanto. Elas aparecem quando vocês têm conteúdos da mesma matéria.
              </p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {perfil.disciplinas_em_comum.map((d) => (
                  <li
                    key={d}
                    className="px-2.5 py-1 rounded-lg bg-app-raised border border-app-line text-sm text-app-fg"
                  >
                    {d}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      )}
    </div>
  )
}

// --- Página -----------------------------------------------------------------

export default function ComunidadePage() {
  // undefined = carregando; null = ainda não entrou na comunidade.
  const [perfil, setPerfil] = useState(undefined)
  const [erroPerfil, setErroPerfil] = useState(null)
  const [editandoApelido, setEditandoApelido] = useState(false)
  // { tipo: 'feed' } | { tipo: 'post', id } | { tipo: 'usuario', id }
  const [tela, setTela] = useState({ tipo: 'feed' })

  useEffect(() => {
    apiGet('/comunidade/perfil')
      .then(setPerfil)
      .catch((e) => {
        if (e.status === 404) setPerfil(null)
        else setErroPerfil(e.message)
      })
  }, [])

  const abrirPost = (id) => setTela({ tipo: 'post', id })
  const abrirUsuario = (id) => setTela({ tipo: 'usuario', id })
  const voltar = () => setTela({ tipo: 'feed' })

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-app-fg">Comunidade</h1>
          <p className="text-sm text-app-muted mt-1">
            Troque dúvidas e dicas com quem também está estudando.
          </p>
        </div>
        {perfil && !editandoApelido && (
          <p className="text-sm text-app-muted">
            Você é <span className="text-app-fg font-medium">{perfil.apelido}</span> ·{' '}
            <BotaoTexto onClick={() => setEditandoApelido(true)}>alterar</BotaoTexto>
          </p>
        )}
      </div>

      {erroPerfil && <p className="text-sm text-status-atrasado-fg">Erro ao carregar: {erroPerfil}</p>}

      {(perfil === null || editandoApelido) && (
        <Card className="space-y-3">
          {!editandoApelido && (
            <div>
              <h2 className="text-base font-medium text-app-fg">Escolha um apelido</h2>
              <p className="text-sm text-app-muted mt-0.5">
                Para postar e comentar você precisa de um apelido. Dá para ler o feed sem ele.
              </p>
            </div>
          )}
          <FormApelido
            atual={perfil?.apelido}
            onSalvo={(p) => {
              setPerfil(p)
              setEditandoApelido(false)
            }}
            onCancelar={editandoApelido ? () => setEditandoApelido(false) : null}
          />
        </Card>
      )}

      {perfil !== undefined && tela.tipo === 'feed' && (
        <Feed perfil={perfil} onAbrirPost={abrirPost} onAbrirUsuario={abrirUsuario} />
      )}
      {tela.tipo === 'post' && (
        <DetalhePost
          key={tela.id}
          id={tela.id}
          perfil={perfil}
          onVoltar={voltar}
          onAbrirUsuario={abrirUsuario}
        />
      )}
      {tela.tipo === 'usuario' && (
        <PerfilPublico key={tela.id} id={tela.id} onVoltar={voltar} />
      )}
    </div>
  )
}
