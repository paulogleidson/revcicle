from contextlib import contextmanager

import pytest

from app import models
from app.auth import get_current_user_id
from app.main import app
from app.services.comunidade import corresponde_busca, disciplinas_em_comum, normalizar_texto

OUTRO_ID = 2
TERCEIRO_ID = 3


@contextmanager
def como_usuario(usuario_id: int):
    """Troca o usuário logado durante o bloco (o padrão do conftest é o id 1)."""
    anterior = app.dependency_overrides[get_current_user_id]
    app.dependency_overrides[get_current_user_id] = lambda: usuario_id
    try:
        yield
    finally:
        app.dependency_overrides[get_current_user_id] = anterior


@pytest.fixture()
def outro_usuario(db_session):
    db_session.add(models.Usuario(id=OUTRO_ID, email="outro@local", senha_hash=None))
    db_session.commit()
    return OUTRO_ID


@pytest.fixture()
def terceiro_usuario(db_session):
    db_session.add(models.Usuario(id=TERCEIRO_ID, email="terceiro@local", senha_hash=None))
    db_session.commit()
    return TERCEIRO_ID


def _criar_perfil(client, apelido):
    r = client.put("/comunidade/perfil", json={"apelido": apelido})
    assert r.status_code == 200, r.text
    return r.json()


def _criar_comunidade(client, nome, descricao=None):
    r = client.post("/comunidade/comunidades", json={"nome": nome, "descricao": descricao})
    assert r.status_code == 201, r.text
    return r.json()


def _entrar(client, comunidade_id):
    r = client.post(f"/comunidade/comunidades/{comunidade_id}/membros")
    assert r.status_code == 200, r.text
    return r.json()


def _postar(client, comunidade_id, texto):
    r = client.post(f"/comunidade/comunidades/{comunidade_id}/posts", json={"texto": texto})
    assert r.status_code == 201, r.text
    return r.json()


def _comentar(client, post_id, texto):
    r = client.post(f"/comunidade/posts/{post_id}/comentarios", json={"texto": texto})
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture()
def comunidade_do_outro(client, outro_usuario):
    """Comunidade criada pelo usuário 2; o usuário 1 já tem perfil mas não entrou."""
    _criar_perfil(client, "eu-mesmo")
    with como_usuario(outro_usuario):
        _criar_perfil(client, "Concurseira")
        return _criar_comunidade(client, "Português para Concursos", "Gramática e interpretação")


# --- Regras puras -----------------------------------------------------------


def test_normalizar_texto_ignora_acento_caixa_e_espacos():
    assert normalizar_texto("  Matemática   Básica ") == "matematica basica"
    assert normalizar_texto("MATEMATICA BÁSICA") == "matematica basica"


def test_disciplinas_em_comum_usa_grafia_de_quem_ve_e_ordena():
    minhas = ["Português", "matemática", "História", "Matemática"]
    dele = ["MATEMATICA", "portugues", "Física"]

    assert disciplinas_em_comum(minhas, dele) == ["matemática", "Português"]


def test_disciplinas_em_comum_vazia_quando_nao_ha_intersecao():
    assert disciplinas_em_comum(["Química"], ["Biologia"]) == []
    assert disciplinas_em_comum([], ["Biologia"]) == []


def test_corresponde_busca_por_trecho_sem_acento():
    assert corresponde_busca("Matemática p/ Concursos", "MATEMATICA")
    assert corresponde_busca("Matemática p/ Concursos", "concur")
    assert not corresponde_busca("Direito Constitucional", "port")


# --- Perfil -----------------------------------------------------------------


def test_perfil_inexistente_devolve_404(client):
    assert client.get("/comunidade/perfil").status_code == 404


def test_cria_e_renomeia_perfil(client):
    criado = _criar_perfil(client, "  paulo.g  ")
    assert criado["apelido"] == "paulo.g"

    _criar_perfil(client, "Paulo G")
    assert client.get("/comunidade/perfil").json()["apelido"] == "Paulo G"


@pytest.mark.parametrize("apelido", ["ab", "x" * 31, "tem@arroba", "   "])
def test_apelido_invalido_devolve_422(client, apelido):
    assert client.put("/comunidade/perfil", json={"apelido": apelido}).status_code == 422


def test_apelido_repetido_sem_diferenciar_maiusculas_devolve_409(client, outro_usuario):
    with como_usuario(outro_usuario):
        _criar_perfil(client, "Concurseira")

    assert client.put("/comunidade/perfil", json={"apelido": "concurseira"}).status_code == 409


def test_perfil_publico_mostra_disciplinas_em_comum_e_total_de_posts(
    client, db_session, comunidade_do_outro
):
    db_session.add_all(
        [
            models.Conteudo(usuario_id=1, titulo="Crase", materia="Português"),
            models.Conteudo(usuario_id=1, titulo="Frações", materia="Matemática"),
            models.Conteudo(usuario_id=OUTRO_ID, titulo="Regência", materia="portugues"),
            models.Conteudo(usuario_id=OUTRO_ID, titulo="Leis", materia="Direito"),
        ]
    )
    db_session.commit()
    with como_usuario(OUTRO_ID):
        _postar(client, comunidade_do_outro["id"], "primeiro")
        _postar(client, comunidade_do_outro["id"], "segundo")

    body = client.get(f"/comunidade/usuarios/{OUTRO_ID}").json()

    assert body["apelido"] == "Concurseira"
    assert body["total_posts"] == 2
    assert body["disciplinas_em_comum"] == ["Português"]
    assert "email" not in body


def test_perfil_publico_de_quem_nao_entrou_na_comunidade_devolve_404(client, outro_usuario):
    assert client.get(f"/comunidade/usuarios/{OUTRO_ID}").status_code == 404


# --- Comunidades ------------------------------------------------------------


def test_criar_comunidade_sem_perfil_devolve_403(client):
    r = client.post("/comunidade/comunidades", json={"nome": "Minha comunidade"})
    assert r.status_code == 403


def test_quem_cria_vira_dono_e_membro(client):
    _criar_perfil(client, "eu-mesmo")

    c = _criar_comunidade(client, "  Cálculo I  ", "")

    assert c["nome"] == "Cálculo I"
    assert c["descricao"] is None
    assert c["dono"]["apelido"] == "eu-mesmo"
    assert c["total_membros"] == 1
    assert c["sou_membro"] is True
    assert c["sou_dono"] is True


@pytest.mark.parametrize("nome", ["ab", "x" * 41, "   "])
def test_nome_de_comunidade_invalido_devolve_422(client, nome):
    _criar_perfil(client, "eu-mesmo")
    assert client.post("/comunidade/comunidades", json={"nome": nome}).status_code == 422


def test_nome_de_comunidade_repetido_devolve_409(client, comunidade_do_outro):
    r = client.post("/comunidade/comunidades", json={"nome": "PORTUGUÊS PARA CONCURSOS"})
    assert r.status_code == 409


def test_busca_por_nome_ignora_acento_e_caixa(client, comunidade_do_outro):
    _criar_comunidade(client, "Matemática Básica")

    achadas = client.get("/comunidade/comunidades", params={"busca": "portugues"}).json()
    todas = client.get("/comunidade/comunidades").json()

    assert [c["nome"] for c in achadas] == ["Português para Concursos"]
    assert achadas[0]["sou_membro"] is False
    assert {c["nome"] for c in todas} == {"Português para Concursos", "Matemática Básica"}


def test_lista_ordena_por_numero_de_membros(client, comunidade_do_outro, terceiro_usuario):
    _criar_comunidade(client, "Aaa pouco popular")
    with como_usuario(terceiro_usuario):
        _criar_perfil(client, "Terceira")
        _entrar(client, comunidade_do_outro["id"])

    nomes = [c["nome"] for c in client.get("/comunidade/comunidades").json()]

    assert nomes == ["Português para Concursos", "Aaa pouco popular"]


def test_minhas_lista_so_as_que_participo(client, comunidade_do_outro):
    _criar_comunidade(client, "Minha comunidade")

    minhas = client.get("/comunidade/comunidades", params={"minhas": True}).json()

    assert [c["nome"] for c in minhas] == ["Minha comunidade"]


def test_entrar_e_sair_da_comunidade(client, comunidade_do_outro):
    cid = comunidade_do_outro["id"]

    entrou = _entrar(client, cid)
    de_novo = _entrar(client, cid)  # idempotente
    saiu = client.delete(f"/comunidade/comunidades/{cid}/membros").json()

    assert (entrou["sou_membro"], entrou["total_membros"]) == (True, 2)
    assert de_novo["total_membros"] == 2
    assert (saiu["sou_membro"], saiu["total_membros"]) == (False, 1)


def test_entrar_sem_perfil_devolve_403(client, outro_usuario, terceiro_usuario):
    with como_usuario(outro_usuario):
        _criar_perfil(client, "Concurseira")
        c = _criar_comunidade(client, "Comunidade X")
    with como_usuario(terceiro_usuario):
        assert client.post(f"/comunidade/comunidades/{c['id']}/membros").status_code == 403


def test_dono_nao_pode_sair(client):
    _criar_perfil(client, "eu-mesmo")
    c = _criar_comunidade(client, "Minha comunidade")

    assert client.delete(f"/comunidade/comunidades/{c['id']}/membros").status_code == 409


def test_comunidade_inexistente_devolve_404(client):
    assert client.get("/comunidade/comunidades/999").status_code == 404
    assert client.get("/comunidade/comunidades/999/posts").status_code == 404


def test_so_o_dono_apaga_a_comunidade_e_tudo_vai_junto(client, db_session, comunidade_do_outro):
    cid = comunidade_do_outro["id"]
    _entrar(client, cid)
    post = _postar(client, cid, "post")
    _comentar(client, post["id"], "comentário")

    assert client.delete(f"/comunidade/comunidades/{cid}").status_code == 403
    with como_usuario(OUTRO_ID):
        assert client.delete(f"/comunidade/comunidades/{cid}").status_code == 204

    assert client.get(f"/comunidade/comunidades/{cid}").status_code == 404
    assert db_session.query(models.Post).count() == 0
    assert db_session.query(models.Comentario).count() == 0
    assert db_session.query(models.MembroComunidade).count() == 0


# --- Posts ------------------------------------------------------------------


def test_nao_membro_le_mas_nao_posta(client, comunidade_do_outro):
    cid = comunidade_do_outro["id"]
    with como_usuario(OUTRO_ID):
        _postar(client, cid, "post do dono")

    feed = client.get(f"/comunidade/comunidades/{cid}/posts")
    r = client.post(f"/comunidade/comunidades/{cid}/posts", json={"texto": "oi"})

    assert [p["texto"] for p in feed.json()] == ["post do dono"]
    assert r.status_code == 403


def test_post_vazio_ou_longo_demais_devolve_422(client):
    _criar_perfil(client, "eu-mesmo")
    cid = _criar_comunidade(client, "Minha comunidade")["id"]
    url = f"/comunidade/comunidades/{cid}/posts"

    assert client.post(url, json={"texto": "   "}).status_code == 422
    assert client.post(url, json={"texto": "x" * 1001}).status_code == 422


def test_feed_e_so_da_comunidade_mais_recentes_primeiro(client, comunidade_do_outro):
    cid = comunidade_do_outro["id"]
    outra = _criar_comunidade(client, "Outra comunidade")["id"]
    _entrar(client, cid)
    _postar(client, cid, "primeiro")
    _postar(client, outra, "em outra comunidade")
    with como_usuario(OUTRO_ID):
        _postar(client, cid, "segundo")

    feed = client.get(f"/comunidade/comunidades/{cid}/posts").json()

    assert [p["texto"] for p in feed] == ["segundo", "primeiro"]
    assert [p["autor"]["apelido"] for p in feed] == ["Concurseira", "eu-mesmo"]
    assert [(p["meu"], p["pode_apagar"]) for p in feed] == [(False, False), (True, True)]


def test_feed_pagina_com_antes_de_e_limite(client):
    _criar_perfil(client, "eu-mesmo")
    cid = _criar_comunidade(client, "Minha comunidade")["id"]
    ids = [_postar(client, cid, f"post {i}")["id"] for i in range(5)]
    url = f"/comunidade/comunidades/{cid}/posts"

    primeira = client.get(url, params={"limite": 2}).json()
    segunda = client.get(url, params={"limite": 2, "antes_de": primeira[-1]["id"]}).json()

    assert [p["id"] for p in primeira] == [ids[4], ids[3]]
    assert [p["id"] for p in segunda] == [ids[2], ids[1]]


def test_detalhe_traz_comunidade_comentarios_e_contagem(client, comunidade_do_outro):
    cid = comunidade_do_outro["id"]
    _entrar(client, cid)
    post = _postar(client, cid, "dúvida sobre crase")
    with como_usuario(OUTRO_ID):
        _comentar(client, post["id"], "antes de 'a'")
    _comentar(client, post["id"], "valeu!")

    detalhe = client.get(f"/comunidade/posts/{post['id']}").json()

    assert detalhe["comunidade_nome"] == "Português para Concursos"
    assert detalhe["sou_membro"] is True
    assert detalhe["total_comentarios"] == 2
    assert [(c["autor"]["apelido"], c["meu"]) for c in detalhe["comentarios"]] == [
        ("Concurseira", False),
        ("eu-mesmo", True),
    ]
    assert client.get(f"/comunidade/comunidades/{cid}/posts").json()[0]["total_comentarios"] == 2


def test_detalhe_de_post_inexistente_devolve_404(client):
    assert client.get("/comunidade/posts/999").status_code == 404


def test_autor_apaga_o_proprio_post_com_comentarios(client, db_session):
    _criar_perfil(client, "eu-mesmo")
    cid = _criar_comunidade(client, "Minha comunidade")["id"]
    post = _postar(client, cid, "vou apagar")
    _comentar(client, post["id"], "c1")

    assert client.delete(f"/comunidade/posts/{post['id']}").status_code == 204
    assert client.get(f"/comunidade/posts/{post['id']}").status_code == 404
    assert db_session.query(models.Comentario).count() == 0


def test_dono_da_comunidade_modera_posts_e_comentarios(client, comunidade_do_outro, terceiro_usuario):
    cid = comunidade_do_outro["id"]
    _entrar(client, cid)
    post = _postar(client, cid, "post do membro")
    with como_usuario(terceiro_usuario):
        _criar_perfil(client, "Terceira")
        _entrar(client, cid)
        comentario = _comentar(client, post["id"], "comentário impróprio")
        # Membro comum não apaga o que é dos outros.
        assert client.delete(f"/comunidade/posts/{post['id']}").status_code == 403

    with como_usuario(OUTRO_ID):
        visto_pelo_dono = client.get(f"/comunidade/posts/{post['id']}").json()
        assert visto_pelo_dono["pode_apagar"] is True
        assert visto_pelo_dono["comentarios"][0]["pode_apagar"] is True
        assert client.delete(f"/comunidade/comentarios/{comentario['id']}").status_code == 204
        assert client.delete(f"/comunidade/posts/{post['id']}").status_code == 204


# --- Comentários ------------------------------------------------------------


def test_nao_membro_nao_comenta(client, comunidade_do_outro):
    cid = comunidade_do_outro["id"]
    with como_usuario(OUTRO_ID):
        post = _postar(client, cid, "post")

    r = client.post(f"/comunidade/posts/{post['id']}/comentarios", json={"texto": "oi"})

    assert r.status_code == 403
    assert client.get(f"/comunidade/posts/{post['id']}").json()["sou_membro"] is False


def test_comentar_em_post_inexistente_devolve_404(client):
    _criar_perfil(client, "eu-mesmo")
    assert client.post("/comunidade/posts/999/comentarios", json={"texto": "oi"}).status_code == 404


def test_membro_comum_so_apaga_o_proprio_comentario(client, comunidade_do_outro, terceiro_usuario):
    cid = comunidade_do_outro["id"]
    _entrar(client, cid)
    post = _postar(client, cid, "post")
    with como_usuario(terceiro_usuario):
        _criar_perfil(client, "Terceira")
        _entrar(client, cid)
        dela = _comentar(client, post["id"], "dela")
    meu = _comentar(client, post["id"], "meu")

    # Sou autor do post, mas não dono da comunidade: não apago comentário alheio.
    assert client.delete(f"/comunidade/comentarios/{dela['id']}").status_code == 403
    assert client.delete(f"/comunidade/comentarios/{meu['id']}").status_code == 204
    restantes = client.get(f"/comunidade/posts/{post['id']}").json()["comentarios"]
    assert [c["texto"] for c in restantes] == ["dela"]
