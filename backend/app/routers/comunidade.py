from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.database import get_db
from app.models import Comentario, Comunidade, Conteudo, MembroComunidade, Perfil, Post
from app.schemas import (
    AutorOut,
    ComentarioIn,
    ComentarioOut,
    ComunidadeIn,
    ComunidadeOut,
    PerfilIn,
    PerfilOut,
    PerfilPublicoOut,
    PostDetalheOut,
    PostIn,
    PostOut,
)
from app.services.comunidade import corresponde_busca, disciplinas_em_comum

router = APIRouter(prefix="/comunidade", tags=["comunidade"])

LIMITE_LISTA_COMUNIDADES = 30


def _exigir_perfil(db: Session, usuario_id: int) -> Perfil:
    perfil = db.get(Perfil, usuario_id)
    if perfil is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="crie seu perfil na comunidade antes de participar",
        )
    return perfil


def _obter_comunidade(db: Session, comunidade_id: int) -> Comunidade:
    comunidade = db.get(Comunidade, comunidade_id)
    if comunidade is None:
        raise HTTPException(status_code=404, detail="comunidade não encontrada")
    return comunidade


def _eh_membro(db: Session, comunidade_id: int, usuario_id: int) -> bool:
    return db.get(MembroComunidade, (comunidade_id, usuario_id)) is not None


def _exigir_membro(db: Session, comunidade_id: int, usuario_id: int) -> Perfil:
    perfil = _exigir_perfil(db, usuario_id)
    if not _eh_membro(db, comunidade_id, usuario_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="entre na comunidade para participar",
        )
    return perfil


def _apelido(db: Session, usuario_id: int) -> str:
    return db.get(Perfil, usuario_id).apelido


def _total_comentarios_subq():
    return (
        select(Comentario.post_id, func.count(Comentario.id).label("total"))
        .group_by(Comentario.post_id)
        .subquery()
    )


def _post_out(post: Post, apelido: str, total: int | None, usuario_id: int, dono_id: int) -> PostOut:
    return PostOut(
        id=post.id,
        comunidade_id=post.comunidade_id,
        autor=AutorOut(usuario_id=post.usuario_id, apelido=apelido),
        texto=post.texto,
        criado_em=post.criado_em,
        total_comentarios=total or 0,
        meu=post.usuario_id == usuario_id,
        pode_apagar=usuario_id in (post.usuario_id, dono_id),
    )


def _comentario_out(c: Comentario, apelido: str, usuario_id: int, dono_id: int) -> ComentarioOut:
    return ComentarioOut(
        id=c.id,
        post_id=c.post_id,
        autor=AutorOut(usuario_id=c.usuario_id, apelido=apelido),
        texto=c.texto,
        criado_em=c.criado_em,
        meu=c.usuario_id == usuario_id,
        pode_apagar=usuario_id in (c.usuario_id, dono_id),
    )


def _comunidades_out(db: Session, usuario_id: int, ids: list[int] | None = None) -> list[ComunidadeOut]:
    """Comunidades com dono, total de membros e se o usuário logado participa.

    Ordem: mais membros primeiro, depois nome.
    """
    totais = (
        select(MembroComunidade.comunidade_id, func.count().label("total"))
        .group_by(MembroComunidade.comunidade_id)
        .subquery()
    )
    query = (
        db.query(Comunidade, Perfil.apelido, totais.c.total)
        .join(Perfil, Perfil.usuario_id == Comunidade.dono_id)
        .outerjoin(totais, totais.c.comunidade_id == Comunidade.id)
    )
    if ids is not None:
        query = query.filter(Comunidade.id.in_(ids))
    minhas = set(
        db.scalars(
            select(MembroComunidade.comunidade_id).where(MembroComunidade.usuario_id == usuario_id)
        )
    )
    saida = [
        ComunidadeOut(
            id=c.id,
            nome=c.nome,
            descricao=c.descricao,
            dono=AutorOut(usuario_id=c.dono_id, apelido=apelido),
            total_membros=total or 0,
            sou_membro=c.id in minhas,
            sou_dono=c.dono_id == usuario_id,
            criado_em=c.criado_em,
        )
        for c, apelido, total in query.all()
    ]
    saida.sort(key=lambda c: (-c.total_membros, c.nome.casefold()))
    return saida


# --- Perfil -----------------------------------------------------------------


@router.get("/perfil", response_model=PerfilOut)
def obter_meu_perfil(
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> Perfil:
    perfil = db.get(Perfil, usuario_id)
    if perfil is None:
        raise HTTPException(status_code=404, detail="perfil não criado")
    return perfil


@router.put("/perfil", response_model=PerfilOut)
def salvar_meu_perfil(
    payload: PerfilIn,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> Perfil:
    """Cria ou renomeia o perfil. Apelido é único sem diferenciar maiúsculas."""
    em_uso = (
        db.query(Perfil)
        .filter(func.lower(Perfil.apelido) == payload.apelido.lower(), Perfil.usuario_id != usuario_id)
        .first()
    )
    if em_uso is not None:
        raise HTTPException(status_code=409, detail="apelido já está em uso")

    perfil = db.get(Perfil, usuario_id)
    if perfil is None:
        perfil = Perfil(usuario_id=usuario_id, apelido=payload.apelido)
        db.add(perfil)
    else:
        perfil.apelido = payload.apelido
    try:
        db.commit()
    except IntegrityError:
        # Corrida entre duas requisições com o mesmo apelido.
        db.rollback()
        raise HTTPException(status_code=409, detail="apelido já está em uso")
    db.refresh(perfil)
    return perfil


@router.get("/usuarios/{outro_id}", response_model=PerfilPublicoOut)
def ver_perfil(
    outro_id: int,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> PerfilPublicoOut:
    perfil = db.get(Perfil, outro_id)
    if perfil is None:
        raise HTTPException(status_code=404, detail="perfil não encontrado")

    def materias(uid: int) -> list[str]:
        return list(db.scalars(select(Conteudo.materia).where(Conteudo.usuario_id == uid)))

    total_posts = db.scalar(select(func.count(Post.id)).where(Post.usuario_id == outro_id))
    return PerfilPublicoOut(
        usuario_id=perfil.usuario_id,
        apelido=perfil.apelido,
        membro_desde=perfil.criado_em,
        total_posts=total_posts or 0,
        disciplinas_em_comum=disciplinas_em_comum(materias(usuario_id), materias(outro_id)),
    )


# --- Comunidades ------------------------------------------------------------


@router.get("/comunidades", response_model=list[ComunidadeOut])
def listar_comunidades(
    busca: str | None = Query(default=None, max_length=40, description="Trecho do nome"),
    minhas: bool = Query(default=False, description="Só as comunidades em que o usuário entrou"),
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> list[ComunidadeOut]:
    """Sem filtros devolve as mais populares; `busca` ignora acento e caixa.

    O filtro por nome roda em Python (volume pequeno) para usar a mesma
    normalização das disciplinas em comum.
    """
    comunidades = _comunidades_out(db, usuario_id)
    if minhas:
        comunidades = [c for c in comunidades if c.sou_membro]
    if busca and busca.strip():
        comunidades = [c for c in comunidades if corresponde_busca(c.nome, busca)]
    return comunidades if minhas else comunidades[:LIMITE_LISTA_COMUNIDADES]


@router.post("/comunidades", response_model=ComunidadeOut, status_code=status.HTTP_201_CREATED)
def criar_comunidade(
    payload: ComunidadeIn,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> ComunidadeOut:
    _exigir_perfil(db, usuario_id)
    em_uso = db.query(Comunidade).filter(func.lower(Comunidade.nome) == payload.nome.lower()).first()
    if em_uso is not None:
        raise HTTPException(status_code=409, detail="já existe uma comunidade com esse nome")

    comunidade = Comunidade(
        nome=payload.nome,
        descricao=payload.descricao or None,
        dono_id=usuario_id,
    )
    db.add(comunidade)
    try:
        db.flush()
        # Quem cria já entra como membro.
        db.add(MembroComunidade(comunidade_id=comunidade.id, usuario_id=usuario_id))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="já existe uma comunidade com esse nome")
    return _comunidades_out(db, usuario_id, ids=[comunidade.id])[0]


@router.get("/comunidades/{comunidade_id}", response_model=ComunidadeOut)
def detalhar_comunidade(
    comunidade_id: int,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> ComunidadeOut:
    _obter_comunidade(db, comunidade_id)
    return _comunidades_out(db, usuario_id, ids=[comunidade_id])[0]


@router.delete("/comunidades/{comunidade_id}", status_code=status.HTTP_204_NO_CONTENT)
def apagar_comunidade(
    comunidade_id: int,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> Response:
    comunidade = _obter_comunidade(db, comunidade_id)
    if comunidade.dono_id != usuario_id:
        raise HTTPException(status_code=403, detail="só o dono pode apagar a comunidade")
    # Posts, comentários e membros vão junto pelos cascades do ORM.
    db.delete(comunidade)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/comunidades/{comunidade_id}/membros", response_model=ComunidadeOut)
def entrar_na_comunidade(
    comunidade_id: int,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> ComunidadeOut:
    _obter_comunidade(db, comunidade_id)
    _exigir_perfil(db, usuario_id)
    if not _eh_membro(db, comunidade_id, usuario_id):
        db.add(MembroComunidade(comunidade_id=comunidade_id, usuario_id=usuario_id))
        try:
            db.commit()
        except IntegrityError:
            # Clique duplo: já entrou na outra requisição.
            db.rollback()
    return _comunidades_out(db, usuario_id, ids=[comunidade_id])[0]


@router.delete("/comunidades/{comunidade_id}/membros", response_model=ComunidadeOut)
def sair_da_comunidade(
    comunidade_id: int,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> ComunidadeOut:
    comunidade = _obter_comunidade(db, comunidade_id)
    if comunidade.dono_id == usuario_id:
        raise HTTPException(
            status_code=409,
            detail="o dono não pode sair; apague a comunidade se quiser encerrá-la",
        )
    membro = db.get(MembroComunidade, (comunidade_id, usuario_id))
    if membro is not None:
        db.delete(membro)
        db.commit()
    return _comunidades_out(db, usuario_id, ids=[comunidade_id])[0]


# --- Posts ------------------------------------------------------------------


@router.get("/comunidades/{comunidade_id}/posts", response_model=list[PostOut])
def listar_posts(
    comunidade_id: int,
    antes_de: int | None = Query(default=None, description="Paginação: só posts com id menor"),
    limite: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> list[PostOut]:
    """Feed da comunidade, mais recentes primeiro. Qualquer usuário lê."""
    comunidade = _obter_comunidade(db, comunidade_id)
    totais = _total_comentarios_subq()
    query = (
        db.query(Post, Perfil.apelido, totais.c.total)
        .join(Perfil, Perfil.usuario_id == Post.usuario_id)
        .outerjoin(totais, totais.c.post_id == Post.id)
        .filter(Post.comunidade_id == comunidade_id)
    )
    if antes_de is not None:
        query = query.filter(Post.id < antes_de)
    rows = query.order_by(Post.id.desc()).limit(limite).all()
    return [_post_out(p, apelido, total, usuario_id, comunidade.dono_id) for p, apelido, total in rows]


@router.post(
    "/comunidades/{comunidade_id}/posts",
    response_model=PostOut,
    status_code=status.HTTP_201_CREATED,
)
def criar_post(
    comunidade_id: int,
    payload: PostIn,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> PostOut:
    comunidade = _obter_comunidade(db, comunidade_id)
    perfil = _exigir_membro(db, comunidade_id, usuario_id)
    post = Post(comunidade_id=comunidade_id, usuario_id=usuario_id, texto=payload.texto)
    db.add(post)
    db.commit()
    db.refresh(post)
    return _post_out(post, perfil.apelido, 0, usuario_id, comunidade.dono_id)


@router.get("/posts/{post_id}", response_model=PostDetalheOut)
def detalhar_post(
    post_id: int,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> PostDetalheOut:
    post = db.get(Post, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="post não encontrado")
    comunidade = post.comunidade

    comentarios = (
        db.query(Comentario, Perfil.apelido)
        .join(Perfil, Perfil.usuario_id == Comentario.usuario_id)
        .filter(Comentario.post_id == post_id)
        .order_by(Comentario.id)
        .all()
    )
    base = _post_out(post, _apelido(db, post.usuario_id), len(comentarios), usuario_id, comunidade.dono_id)
    return PostDetalheOut(
        **base.model_dump(),
        comunidade_nome=comunidade.nome,
        sou_membro=_eh_membro(db, comunidade.id, usuario_id),
        comentarios=[_comentario_out(c, a, usuario_id, comunidade.dono_id) for c, a in comentarios],
    )


@router.delete("/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
def apagar_post(
    post_id: int,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> Response:
    post = db.get(Post, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="post não encontrado")
    # Post é público, então 403 (e não 404) para quem não pode apagar.
    if usuario_id not in (post.usuario_id, post.comunidade.dono_id):
        raise HTTPException(status_code=403, detail="só o autor ou o dono da comunidade podem apagar")
    # Comentários vão junto pelo cascade do relationship `Post.comentarios`.
    db.delete(post)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Comentários ------------------------------------------------------------


@router.post(
    "/posts/{post_id}/comentarios",
    response_model=ComentarioOut,
    status_code=status.HTTP_201_CREATED,
)
def comentar(
    post_id: int,
    payload: ComentarioIn,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> ComentarioOut:
    post = db.get(Post, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="post não encontrado")
    perfil = _exigir_membro(db, post.comunidade_id, usuario_id)
    comentario = Comentario(post_id=post_id, usuario_id=usuario_id, texto=payload.texto)
    db.add(comentario)
    db.commit()
    db.refresh(comentario)
    return _comentario_out(comentario, perfil.apelido, usuario_id, post.comunidade.dono_id)


@router.delete("/comentarios/{comentario_id}", status_code=status.HTTP_204_NO_CONTENT)
def apagar_comentario(
    comentario_id: int,
    db: Session = Depends(get_db),
    usuario_id: int = Depends(get_current_user_id),
) -> Response:
    comentario = db.get(Comentario, comentario_id)
    if comentario is None:
        raise HTTPException(status_code=404, detail="comentário não encontrado")
    if usuario_id not in (comentario.usuario_id, comentario.post.comunidade.dono_id):
        raise HTTPException(status_code=403, detail="só o autor ou o dono da comunidade podem apagar")
    db.delete(comentario)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
