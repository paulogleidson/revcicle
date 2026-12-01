import { useEffect, useState } from 'react'
import Button from '../components/Button'
import Card from '../components/Card'
import ConfirmModal from '../components/ConfirmModal'
import Input from '../components/Input'
import { apiDelete, apiGet, apiPost, apiPut } from '../lib/api'
import { formatarQuando } from '../lib/dates'
import { gravarRota, lerRota } from '../lib/rota'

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

function plural(n, um, varios) {
  return `${n} ${n === 1 ? um : varios}`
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

function Voltar({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-sm text-app-muted hover:text-app-fg"
    >
      ‹ {children}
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
          {salvando ? 'Salvando…' : 'Salvar apelido'}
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

// --- Lista de comunidades ---------------------------------------------------

function CardComunidade({ comunidade, onAbrir }) {
  return (
    <Card padding={false} className="overflow-hidden">
      <button
        type="button"
        onClick={() => onAbrir(comunidade.id)}
        className="w-full text-left px-4 py-3 sm:px-5 sm:py-4 hover:bg-app-raised transition"
      >
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-medium text-app-fg truncate">{comunidade.nome}</span>
          <span className="text-xs text-app-muted shrink-0">
            {comunidade.sou_dono ? 'você é dono' : comunidade.sou_membro ? 'membro' : ''}
          </span>
        </div>
        {comunidade.descricao && (
          <p className="text-sm text-app-muted mt-0.5 line-clamp-2">{comunidade.descricao}</p>
        )}
        <p className="text-xs text-app-muted mt-1">
          {plural(comunidade.total_membros, 'membro', 'membros')} · criada por{' '}
          {comunidade.dono.apelido}
        </p>
      </button>
    </Card>
  )
}

function ListaComunidades({ comunidades, vazio, onAbrir }) {
  if (comunidades === null) return <p className="text-app-muted">Carregando…</p>
  if (comunidades.length === 0) return <p className="text-sm text-app-muted">{vazio}</p>
  return (
    <ul className="space-y-2">
      {comunidades.map((c) => (
        <li key={c.id}>
          <CardComunidade comunidade={c} onAbrir={onAbrir} />
        </li>
      ))}
    </ul>
  )
}

function FormNovaComunidade({ onCriada, onCancelar }) {
  const [nome, setNome] = useState('')
  const [descricao, setDescricao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState(null)

  async function criar(e) {
    e.preventDefault()
    setSalvando(true)
    setErro(null)
    try {
      onCriada(await apiPost('/comunidade/comunidades', { nome, descricao }))
    } catch (e) {
      if (e.status === 409) setErro('Já existe uma comunidade com esse nome.')
      else if (e.status === 422) setErro('O nome precisa ter de 3 a 40 caracteres.')
      else setErro(e.message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card>
      <form onSubmit={criar} className="space-y-3">
        <h2 className="text-base font-medium text-app-fg">Nova comunidade</h2>
        <Input
          type="text"
          placeholder="Nome (ex.: Português para Concursos)"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          minLength={3}
          maxLength={40}
          required
          error={erro}
        />
        <Input
          type="text"
          placeholder="Descrição (opcional)"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          maxLength={200}
          hint="Você será o dono: pode apagar posts e comentários que não combinem com a comunidade."
        />
        <div className="flex gap-2">
          <Button type="submit" disabled={salvando}>
            {salvando ? 'Criando…' : 'Criar comunidade'}
          </Button>
          <Button type="button" variante="secundario" onClick={onCancelar}>
            Cancelar
          </Button>
        </div>
      </form>
    </Card>
  )
}

function Inicio({ perfil, onAbrirComunidade }) {
  const [minhas, setMinhas] = useState(null)
  const [busca, setBusca] = useState('')
  const [resultados, setResultados] = useState(null)
  const [criando, setCriando] = useState(false)
  const [erro, setErro] = useState(null)

  useEffect(() => {
    if (!perfil) return
    apiGet('/comunidade/comunidades?minhas=true')
      .then(setMinhas)
      .catch((e) => setErro(e.message))
  }, [perfil])

  // Busca com pequeno atraso para não disparar uma requisição por tecla.
  useEffect(() => {
    let cancelado = false
    const t = setTimeout(() => {
      const params = new URLSearchParams()
      if (busca.trim()) params.set('busca', busca.trim())
      apiGet(`/comunidade/comunidades?${params}`)
        .then((dados) => {
          if (!cancelado) setResultados(dados)
        })
        .catch((e) => {
          if (!cancelado) setErro(e.message)
        })
    }, 300)
    return () => {
      cancelado = true
      clearTimeout(t)
    }
  }, [busca])

  return (
    <div className="space-y-6">
      {erro && <p className="text-sm text-status-atrasado-fg">Erro ao carregar: {erro}</p>}

      {perfil && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-medium text-app-fg">Minhas comunidades</h2>
            {!criando && (
              <Button variante="secundario" onClick={() => setCriando(true)}>
                + Criar comunidade
              </Button>
            )}
          </div>
          {criando && (
            <FormNovaComunidade
              onCriada={(c) => onAbrirComunidade(c.id)}
              onCancelar={() => setCriando(false)}
            />
          )}
          <ListaComunidades
            comunidades={minhas}
            vazio="Você ainda não participa de nenhuma comunidade. Procure uma abaixo ou crie a sua."
            onAbrir={onAbrirComunidade}
          />
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-base font-medium text-app-fg">Encontrar comunidades</h2>
        <Input
          type="search"
          placeholder="Pesquise pelo nome da comunidade"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-label="Pesquisar comunidades"
        />
        {!busca.trim() && resultados !== null && resultados.length > 0 && (
          <p className="text-xs text-app-muted">Mais populares</p>
        )}
        <ListaComunidades
          comunidades={resultados}
          vazio={
            busca.trim()
              ? `Nenhuma comunidade com "${busca.trim()}" no nome.`
              : 'Ainda não existe nenhuma comunidade. Que tal criar a primeira?'
          }
          onAbrir={onAbrirComunidade}
        />
      </section>
    </div>
  )
}

// --- Comunidade (feed) ------------------------------------------------------

function NovoPost({ comunidadeId, onPublicado }) {
  const [texto, setTexto] = useState('')
  const [publicando, setPublicando] = useState(false)
  const [erro, setErro] = useState(null)

  async function publicar(e) {
    e.preventDefault()
    setPublicando(true)
    setErro(null)
    try {
      onPublicado(await apiPost(`/comunidade/comunidades/${comunidadeId}/posts`, { texto }))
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
          {n === 0 ? 'Ver post' : plural(n, 'comentário', 'comentários')}
        </BotaoTexto>
        {post.pode_apagar && (
          <BotaoTexto perigo onClick={() => onApagar(post)}>
            Apagar
          </BotaoTexto>
        )}
      </div>
    </Card>
  )
}

function ComunidadeView({ id, perfil, onVoltar, onAbrirPost, onAbrirUsuario }) {
  const [comunidade, setComunidade] = useState(null)
  const [posts, setPosts] = useState(null)
  const [temMais, setTemMais] = useState(false)
  const [carregandoMais, setCarregandoMais] = useState(false)
  const [alterandoMembro, setAlterandoMembro] = useState(false)
  const [erro, setErro] = useState(null)
  // { tipo: 'post', post } | { tipo: 'comunidade' }
  const [alvo, setAlvo] = useState(null)
  const [apagando, setApagando] = useState(false)

  async function carregarPosts(antesDe) {
    const params = new URLSearchParams({ limite: LIMITE_FEED })
    if (antesDe) params.set('antes_de', antesDe)
    const pagina = await apiGet(`/comunidade/comunidades/${id}/posts?${params}`)
    setTemMais(pagina.length === LIMITE_FEED)
    return pagina
  }

  useEffect(() => {
    Promise.all([apiGet(`/comunidade/comunidades/${id}`), carregarPosts()])
      .then(([c, p]) => {
        setComunidade(c)
        setPosts(p)
      })
      .catch((e) => setErro(e.status === 404 ? 'Essa comunidade não existe mais.' : e.message))
  }, [id])

  async function carregarMais() {
    setCarregandoMais(true)
    try {
      const pagina = await carregarPosts(posts[posts.length - 1].id)
      setPosts((atuais) => [...atuais, ...pagina])
    } catch (e) {
      setErro(e.message)
    } finally {
      setCarregandoMais(false)
    }
  }

  async function alternarMembro() {
    setAlterandoMembro(true)
    setErro(null)
    try {
      const url = `/comunidade/comunidades/${id}/membros`
      setComunidade(comunidade.sou_membro ? await apiDelete(url) : await apiPost(url, {}))
    } catch (e) {
      setErro(e.message)
    } finally {
      setAlterandoMembro(false)
    }
  }

  async function confirmarApagar() {
    setApagando(true)
    setErro(null)
    try {
      if (alvo.tipo === 'comunidade') {
        await apiDelete(`/comunidade/comunidades/${id}`)
        onVoltar()
        return
      }
      await apiDelete(`/comunidade/posts/${alvo.post.id}`)
      setPosts((atuais) => atuais.filter((p) => p.id !== alvo.post.id))
      setAlvo(null)
    } catch (e) {
      setErro(`Falha ao apagar: ${e.message}`)
    } finally {
      setApagando(false)
    }
  }

  return (
    <div className="space-y-3">
      <Voltar onClick={onVoltar}>Comunidades</Voltar>

      {erro && <p className="text-sm text-status-atrasado-fg">{erro}</p>}
      {!comunidade && !erro && <p className="text-app-muted">Carregando…</p>}

      {comunidade && (
        <>
          <Card className="space-y-3">
            <div>
              <h2 className="text-lg font-medium text-app-fg">{comunidade.nome}</h2>
              {comunidade.descricao && (
                <p className="text-sm text-app-muted mt-0.5">{comunidade.descricao}</p>
              )}
              <p className="text-xs text-app-muted mt-1">
                {plural(comunidade.total_membros, 'membro', 'membros')} · dono:{' '}
                <BotaoAutor autor={comunidade.dono} onAbrirUsuario={onAbrirUsuario} />
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {comunidade.sou_dono ? (
                <BotaoTexto perigo onClick={() => setAlvo({ tipo: 'comunidade' })}>
                  Apagar comunidade
                </BotaoTexto>
              ) : comunidade.sou_membro ? (
                <Button variante="secundario" onClick={alternarMembro} disabled={alterandoMembro}>
                  {alterandoMembro ? '…' : 'Sair da comunidade'}
                </Button>
              ) : perfil ? (
                <Button onClick={alternarMembro} disabled={alterandoMembro}>
                  {alterandoMembro ? '…' : 'Entrar na comunidade'}
                </Button>
              ) : (
                <p className="text-sm text-app-muted">
                  Escolha um apelido em Comunidades para poder entrar.
                </p>
              )}
            </div>
          </Card>

          {comunidade.sou_membro && (
            <NovoPost
              comunidadeId={id}
              onPublicado={(post) => setPosts((atuais) => [post, ...atuais])}
            />
          )}

          {posts !== null && posts.length === 0 && (
            <Card className="p-6 sm:p-8 text-center">
              <p className="text-app-fg font-medium">Nenhum post ainda</p>
              <p className="text-sm text-app-muted mt-1">
                {comunidade.sou_membro
                  ? 'Seja a primeira pessoa a postar.'
                  : 'Entre na comunidade para começar a conversa.'}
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
                    onApagar={(post) => setAlvo({ tipo: 'post', post })}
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
        </>
      )}

      <ConfirmModal
        aberto={alvo !== null}
        titulo={alvo?.tipo === 'comunidade' ? 'Apagar comunidade?' : 'Apagar post?'}
        mensagem={
          alvo?.tipo === 'comunidade'
            ? 'Todos os posts, comentários e membros da comunidade vão ser removidos. Essa ação não tem volta.'
            : 'O post e todos os comentários dele vão ser removidos. Essa ação não tem volta.'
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

// --- Detalhe do post --------------------------------------------------------

function DetalhePost({ id, onVoltarComunidade, onAbrirUsuario }) {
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
        onVoltarComunidade(post.comunidade_id)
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
      {post && (
        <Voltar onClick={() => onVoltarComunidade(post.comunidade_id)}>{post.comunidade_nome}</Voltar>
      )}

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
            {post.pode_apagar && (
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
                    {c.pode_apagar && (
                      <BotaoTexto perigo onClick={() => setAlvo({ tipo: 'comentario', id: c.id })}>
                        Apagar
                      </BotaoTexto>
                    )}
                  </Card>
                </li>
              ))}
            </ul>

            {post.sou_membro ? (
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
              <p className="text-sm text-app-muted">Entre na comunidade para comentar.</p>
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
      <Voltar onClick={onVoltar}>Voltar</Voltar>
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
              · {plural(perfil.total_posts, 'post', 'posts')}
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

// --- Rota (hash da URL) -------------------------------------------------------
// #/comunidade              → início
// #/comunidade/5            → comunidade 5
// #/comunidade/post/12      → post 12
// #/comunidade/usuario/3/…  → perfil 3; o resto é a tela de onde veio (Voltar)

function telaParaRota(tela) {
  if (tela.tipo === 'comunidade') return [tela.id]
  if (tela.tipo === 'post') return ['post', tela.id]
  if (tela.tipo === 'usuario') return ['usuario', tela.id, ...telaParaRota(tela.anterior)]
  return []
}

function rotaParaTela(partes) {
  const idValido = (texto) => {
    const n = Number(texto)
    return Number.isInteger(n) && n > 0 ? n : null
  }
  const [primeira, segunda, ...resto] = partes
  if (primeira === 'post' && idValido(segunda)) return { tipo: 'post', id: idValido(segunda) }
  if (primeira === 'usuario' && idValido(segunda)) {
    return { tipo: 'usuario', id: idValido(segunda), anterior: rotaParaTela(resto) }
  }
  if (idValido(primeira)) return { tipo: 'comunidade', id: idValido(primeira) }
  return { tipo: 'inicio' }
}

function telaInicial() {
  const [aba, ...partes] = lerRota()
  return aba === 'comunidade' ? rotaParaTela(partes) : { tipo: 'inicio' }
}

// --- Página -----------------------------------------------------------------

export default function ComunidadePage() {
  // undefined = carregando; null = ainda não escolheu apelido.
  const [perfil, setPerfil] = useState(undefined)
  const [erroPerfil, setErroPerfil] = useState(null)
  const [editandoApelido, setEditandoApelido] = useState(false)
  // { tipo: 'inicio' } | { tipo: 'comunidade', id } | { tipo: 'post', id }
  // | { tipo: 'usuario', id, anterior }
  const [tela, setTela] = useState(telaInicial)

  useEffect(() => {
    gravarRota(['comunidade', ...telaParaRota(tela)])
  }, [tela])

  useEffect(() => {
    apiGet('/comunidade/perfil')
      .then(setPerfil)
      .catch((e) => {
        if (e.status === 404) setPerfil(null)
        else setErroPerfil(e.message)
      })
  }, [])

  const irInicio = () => setTela({ tipo: 'inicio' })
  const abrirComunidade = (id) => setTela({ tipo: 'comunidade', id })
  const abrirPost = (id) => setTela({ tipo: 'post', id })
  const abrirUsuario = (id) => setTela((atual) => ({ tipo: 'usuario', id, anterior: atual }))

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-app-fg">Comunidades</h1>
          <p className="text-sm text-app-muted mt-1">
            Crie a sua ou entre nas de quem estuda o mesmo que você.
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
                Para criar, entrar e postar em comunidades você precisa de um apelido. Dá para
                ler sem ele.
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

      {perfil !== undefined && tela.tipo === 'inicio' && (
        <Inicio perfil={perfil} onAbrirComunidade={abrirComunidade} />
      )}
      {tela.tipo === 'comunidade' && (
        <ComunidadeView
          key={tela.id}
          id={tela.id}
          perfil={perfil}
          onVoltar={irInicio}
          onAbrirPost={abrirPost}
          onAbrirUsuario={abrirUsuario}
        />
      )}
      {tela.tipo === 'post' && (
        <DetalhePost
          key={tela.id}
          id={tela.id}
          onVoltarComunidade={abrirComunidade}
          onAbrirUsuario={abrirUsuario}
        />
      )}
      {tela.tipo === 'usuario' && (
        <PerfilPublico key={tela.id} id={tela.id} onVoltar={() => setTela(tela.anterior)} />
      )}
    </div>
  )
}
