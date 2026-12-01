-- Schema do MVP — revisão espaçada
-- Alvo: PostgreSQL (Supabase / Neon)
-- Espelho do que está em app/models.py.

CREATE TABLE IF NOT EXISTS usuarios (
    id            SERIAL PRIMARY KEY,
    -- UUID que o Supabase Auth emite no claim `sub` do JWT. Nullable
    -- porque pode existir linha semeada antes da 1ª autenticação.
    supabase_uid  TEXT   UNIQUE,
    email         TEXT   NOT NULL UNIQUE,
    -- Nullable: Supabase Auth gerencia senha; coluna fica só como vestígio.
    senha_hash    TEXT,
    criado_em     TIMESTAMP NOT NULL DEFAULT now()
);

-- Se você já rodou o schema antes desse ajuste, aplique também:
--   ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS supabase_uid TEXT UNIQUE;
--   ALTER TABLE usuarios ALTER COLUMN senha_hash DROP NOT NULL;

CREATE TABLE IF NOT EXISTS conteudos (
    id          SERIAL PRIMARY KEY,
    usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    titulo      TEXT    NOT NULL,
    materia     TEXT    NOT NULL,
    criado_em   TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conteudos_usuario_id
    ON conteudos (usuario_id);

CREATE TABLE IF NOT EXISTS sessoes_revisao (
    id               SERIAL PRIMARY KEY,
    conteudo_id      INTEGER NOT NULL REFERENCES conteudos(id) ON DELETE CASCADE,
    data             DATE    NOT NULL,
    percentual       DOUBLE PRECISION NOT NULL
        CHECK (percentual >= 0 AND percentual <= 100),
    proxima_revisao  DATE    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessoes_conteudo_id
    ON sessoes_revisao (conteudo_id);

-- Para a query do Dashboard ("o que revisar hoje"): filtra por proxima_revisao <= hoje.
CREATE INDEX IF NOT EXISTS idx_sessoes_proxima_revisao
    ON sessoes_revisao (proxima_revisao);

-- Comunidade v1 — só quem cria perfil (apelido) participa; email nunca aparece.
CREATE TABLE IF NOT EXISTS perfis (
    usuario_id  INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
    apelido     TEXT    NOT NULL UNIQUE,
    criado_em   TIMESTAMP NOT NULL DEFAULT now()
);

-- Unicidade sem diferenciar maiúsculas (o backend também checa antes).
CREATE UNIQUE INDEX IF NOT EXISTS idx_perfis_apelido_lower
    ON perfis (lower(apelido));

-- Comunidades criadas pelos usuários (estilo servidor do Discord): qualquer
-- usuário lê, só membros postam/comentam, o dono modera.
CREATE TABLE IF NOT EXISTS comunidades (
    id          SERIAL PRIMARY KEY,
    nome        TEXT    NOT NULL UNIQUE,
    descricao   TEXT,
    dono_id     INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    criado_em   TIMESTAMP NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_comunidades_nome_lower
    ON comunidades (lower(nome));
CREATE INDEX IF NOT EXISTS idx_comunidades_dono_id
    ON comunidades (dono_id);

CREATE TABLE IF NOT EXISTS membros_comunidade (
    comunidade_id  INTEGER NOT NULL REFERENCES comunidades(id) ON DELETE CASCADE,
    usuario_id     INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    entrou_em      TIMESTAMP NOT NULL DEFAULT now(),
    PRIMARY KEY (comunidade_id, usuario_id)
);

CREATE INDEX IF NOT EXISTS idx_membros_comunidade_usuario_id
    ON membros_comunidade (usuario_id);

CREATE TABLE IF NOT EXISTS posts (
    id             SERIAL PRIMARY KEY,
    comunidade_id  INTEGER NOT NULL REFERENCES comunidades(id) ON DELETE CASCADE,
    usuario_id     INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    texto       TEXT    NOT NULL,
    criado_em   TIMESTAMP NOT NULL DEFAULT now()
);

-- Se `posts` já existia sem comunidade (feed geral, antes de 2026-12-01):
--   DELETE FROM posts;  -- só havia posts de teste
--   ALTER TABLE posts ADD COLUMN comunidade_id INTEGER NOT NULL
--       REFERENCES comunidades(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_posts_usuario_id
    ON posts (usuario_id);
CREATE INDEX IF NOT EXISTS idx_posts_comunidade_id
    ON posts (comunidade_id);

CREATE TABLE IF NOT EXISTS comentarios (
    id          SERIAL PRIMARY KEY,
    post_id     INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    texto       TEXT    NOT NULL,
    criado_em   TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comentarios_post_id
    ON comentarios (post_id);
CREATE INDEX IF NOT EXISTS idx_comentarios_usuario_id
    ON comentarios (usuario_id);

-- Row Level Security — fecha o acesso via PostgREST/anon key.
-- Todo o CRUD passa pelo FastAPI, que conecta via role postgres (BYPASSRLS),
-- entao RLS ligada sem policies = frontend nao consegue bater direto no
-- REST do Supabase e ler/escrever linhas de outros usuarios usando so a
-- VITE_SUPABASE_ANON_KEY (que e publica, vai no bundle). Backend segue igual.
ALTER TABLE usuarios         ENABLE ROW LEVEL SECURITY;
ALTER TABLE conteudos        ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessoes_revisao  ENABLE ROW LEVEL SECURITY;
ALTER TABLE perfis             ENABLE ROW LEVEL SECURITY;
ALTER TABLE comunidades        ENABLE ROW LEVEL SECURITY;
ALTER TABLE membros_comunidade ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts            ENABLE ROW LEVEL SECURITY;
ALTER TABLE comentarios      ENABLE ROW LEVEL SECURITY;
