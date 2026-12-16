import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase, configurado } from '../lib/supabase'

/*
  Janela pública de aprovação do cliente (a ponte Baluarte ⇄ Belarte).
  Rota: #/aprovar/<token>  — sem login. Recebe o token por prop (o App
  detecta a rota pelo hash e renderiza esta página fora do portão de login).
  Mostra as peças que estão na coluna "Em aprovação"; ao aprovar, a peça
  pula para a coluna "Aprovado" no Baluarte.
  Visual autossuficiente (identidade B Mídia), independente do tema interno.
*/

const URL_BASE = import.meta.env.VITE_SUPABASE_URL
const publico = (caminho) =>
  caminho ? `${URL_BASE}/storage/v1/object/public/pecas/${caminho}` : ''

const FORMATOS = {
  feed:      'Feed',
  carrossel: 'Carrossel',
  story:     'Story',
  video:     'Vídeo',
}

function formatarData(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })
  } catch { return '' }
}

// ------- Galeria de mídias (imagem única, carrossel ou vídeo) -------
// Com `setas`, mostra botões ‹ › e o contador 1/N (útil no computador, onde não dá para arrastar com o dedo).
function Galeria({ midias, setas = true }) {
  const itens = useMemo(
    () => [...(midias || [])].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)),
    [midias],
  )
  const [ativo, setAtivo] = useState(0)
  const trilho = useRef(null)

  if (!itens.length) return <div className="apr-sem-midia">Sem arte anexada</div>

  function irPara(i) {
    const el = trilho.current
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' })
  }

  return (
    <div className="apr-galeria">
      {setas && itens.length > 1 && (
        <>
          <span className="apr-contador">{ativo + 1}/{itens.length}</span>
          {ativo > 0 && (
            <button type="button" className="apr-seta apr-seta-esq" onClick={() => irPara(ativo - 1)} aria-label="Anterior">‹</button>
          )}
          {ativo < itens.length - 1 && (
            <button type="button" className="apr-seta apr-seta-dir" onClick={() => irPara(ativo + 1)} aria-label="Próxima">›</button>
          )}
        </>
      )}
      <div
        className="apr-trilho"
        ref={trilho}
        onScroll={(e) => {
          const i = Math.round(e.target.scrollLeft / e.target.clientWidth)
          if (i !== ativo) setAtivo(i)
        }}
      >
        {itens.map((m, i) => (
          <div className="apr-slide" key={i}>
            {m.tipo === 'video' ? (
              <video src={publico(m.caminho)} controls playsInline preload="metadata" />
            ) : (
              <img src={publico(m.caminho)} alt={m.nome || `Arte ${i + 1}`} loading="lazy" />
            )}
          </div>
        ))}
      </div>
      {itens.length > 1 && (
        <div className="apr-pontos">
          {itens.map((_, i) => <span key={i} className={i === ativo ? 'is-ativo' : ''} onClick={() => irPara(i)} style={{ cursor: 'pointer' }} />)}
        </div>
      )}
    </div>
  )
}

// ------- Exemplo de feed: como as artes ficam juntas no perfil -------
// Instagram mostra o perfil em grade de 3 colunas com recorte 3:4; a mais nova fica no canto de cima à esquerda.
// Entram as peças em aprovação (mais novas) e as aprovadas; story não aparece no feed.
function primeiraMidia(p) {
  return [...(p.midias || [])].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))[0]
}

// ------- Prévia de um post do feed (janela por cima da página) -------
function PreviaPost({ peca, nomeCliente, aoFechar, aoIrAprovar }) {
  useEffect(() => {
    const tecla = (e) => { if (e.key === 'Escape') aoFechar() }
    document.addEventListener('keydown', tecla)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden' // a página de trás não rola enquanto a prévia está aberta
    return () => { document.removeEventListener('keydown', tecla); document.body.style.overflow = overflow }
  }, [aoFechar])

  return (
    <div className="apr-previa-fundo" onClick={aoFechar}>
      <div className="apr-previa" role="dialog" aria-modal="true" aria-label="Prévia do post" onClick={(e) => e.stopPropagation()}>
        <div className="apr-previa-topo">
          <span className="apr-feed-avatar apr-previa-avatar">{(nomeCliente || '?').replace('@', '').charAt(0).toUpperCase()}</span>
          <span className="apr-feed-nome">{nomeCliente}</span>
          <span className={`apr-previa-situacao ${peca.situacao === 'aprovada' ? 'is-aprovada' : ''}`}>
            {peca.situacao === 'nova' ? 'Nova' : '✓ Aprovada'}
          </span>
          <button type="button" className="apr-previa-fechar" onClick={aoFechar} aria-label="Fechar">×</button>
        </div>
        <div className="apr-previa-rolagem">
          <Galeria midias={peca.midias} setas />
          <div className="apr-previa-texto">
            {peca.legenda
              ? <p className="apr-legenda"><b>{nomeCliente}</b> {peca.legenda}</p>
              : <p className="apr-previa-sem-legenda">Sem legenda.</p>}
            {peca.prazo && <p className="apr-prazo">Publicar em {formatarData(peca.prazo)}</p>}
          </div>
        </div>
        {peca.situacao === 'nova' && (
          <div className="apr-previa-rodape">
            <button type="button" className="apr-botao-aprovar" onClick={aoIrAprovar}>Ir para aprovar ou comentar</button>
          </div>
        )}
      </div>
    </div>
  )
}

function ExemploFeed({ nomeCliente, pendentes, aprovados }) {
  const [abertaId, setAbertaId] = useState(null)
  const pecas = [
    ...pendentes.map((p) => ({ ...p, situacao: 'nova' })),
    ...aprovados.map((p) => ({ ...p, situacao: 'aprovada' })),
  ].filter((p) => p.formato !== 'story' && primeiraMidia(p))
  if (pecas.length === 0) return null

  // completa a última linha para a grade não ficar torta
  const vazios = (3 - (pecas.length % 3)) % 3
  const aberta = pecas.find((p) => p.id === abertaId)

  function irPara(p) {
    const el = document.getElementById(`peca-${p.id}`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    el.classList.add('is-destacado')
    setTimeout(() => el.classList.remove('is-destacado'), 1600)
  }

  return (
    <section className="apr-feed" aria-label="Exemplo de feed">
      {aberta && (
        <PreviaPost
          peca={aberta}
          nomeCliente={nomeCliente}
          aoFechar={() => setAbertaId(null)}
          aoIrAprovar={() => { setAbertaId(null); setTimeout(() => irPara(aberta), 50) }}
        />
      )}
      <div className="apr-feed-topo">
        <h2>Exemplo de feed</h2>
        <p>Assim as artes ficam juntas no seu perfil. Toque numa arte para ver o post: passar o carrossel e ler a legenda. As marcadas como “Nova” estão esperando a sua aprovação.</p>
      </div>
      <div className="apr-feed-perfil">
        <span className="apr-feed-avatar">{(nomeCliente || '?').replace('@', '').charAt(0).toUpperCase()}</span>
        <span className="apr-feed-nome">{nomeCliente}</span>
      </div>
      <div className="apr-feed-abas"><span>Publicações</span></div>
      <div className="apr-feed-grade">
        {pecas.map((p) => {
          const m = primeiraMidia(p)
          const carrossel = (p.midias || []).length > 1
          return (
            <button type="button" key={p.id} className="apr-feed-item" onClick={() => setAbertaId(p.id)} title={p.titulo || ''}>
              {m.tipo === 'video'
                ? <video src={`${publico(m.caminho)}#t=0.1`} muted playsInline preload="metadata" />
                : <img src={publico(m.caminho)} alt={p.titulo || 'Arte'} loading="lazy" />}
              <span className={`apr-feed-selo ${p.situacao === 'aprovada' ? 'is-aprovada' : ''}`}>
                {p.situacao === 'nova' ? 'Nova' : '✓'}
              </span>
              {carrossel && (
                <svg className="apr-feed-icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-label="Carrossel">
                  <rect x="7" y="7" width="13" height="13" rx="2" /><path d="M4 16V6a2 2 0 0 1 2-2h10" />
                </svg>
              )}
              {!carrossel && m.tipo === 'video' && (
                <svg className="apr-feed-icone" viewBox="0 0 24 24" fill="currentColor" aria-label="Vídeo"><path d="M8 5v14l11-7z" /></svg>
              )}
            </button>
          )
        })}
        {Array.from({ length: vazios }, (_, i) => <span key={`v${i}`} className="apr-feed-vazio" />)}
      </div>
    </section>
  )
}

// ------- Comentários de uma peça -------
function Comentarios({ lista }) {
  if (!lista?.length) return null
  return (
    <div className="apr-comentarios">
      {lista.map((c, i) => (
        <div className={`apr-comentario ${c.origem === 'cliente' ? 'is-cliente' : ''}`} key={i}>
          <span className="apr-comentario-autor">{c.autor || 'Equipe'}</span>
          <p>{c.texto}</p>
        </div>
      ))}
    </div>
  )
}

// ------- Cartão de uma peça em aprovação -------
function CartaoPeca({ token, peca, nomeCliente, aoAprovar }) {
  const [texto, setTexto] = useState('')
  const [comentarios, setComentarios] = useState(peca.comentarios || [])
  const [enviando, setEnviando] = useState(false)
  const [aprovando, setAprovando] = useState(false)
  const [erro, setErro] = useState('')

  async function comentar() {
    const t = texto.trim()
    if (!t) return
    setEnviando(true); setErro('')
    const { error } = await supabase.rpc('aprovacao_comentar', {
      p_token: token, p_tarefa_id: peca.id, p_nome: nomeCliente || null, p_texto: t,
    })
    setEnviando(false)
    if (error) { setErro('Não deu para enviar agora. Tente de novo.'); return }
    setComentarios((c) => [...c, { texto: t, autor: nomeCliente || 'Você', origem: 'cliente' }])
    setTexto('')
  }

  async function aprovar() {
    setAprovando(true); setErro('')
    const { error } = await supabase.rpc('aprovacao_aprovar', { p_token: token, p_tarefa_id: peca.id })
    if (error) { setAprovando(false); setErro('Não deu para aprovar agora. Tente de novo.'); return }
    aoAprovar(peca.id)
  }

  return (
    <article className="apr-cartao" id={`peca-${peca.id}`} style={{ scrollMarginTop: 16 }}>
      <Galeria midias={peca.midias} />

      <div className="apr-corpo">
        <div className="apr-cabeca">
          {peca.formato && <span className="apr-selo">{FORMATOS[peca.formato] || peca.formato}</span>}
          {peca.prazo && <span className="apr-prazo">Publicar em {formatarData(peca.prazo)}</span>}
        </div>

        {peca.titulo && <h3 className="apr-titulo">{peca.titulo}</h3>}
        {peca.legenda && <p className="apr-legenda">{peca.legenda}</p>}

        <Comentarios lista={comentarios} />

        <div className="apr-acao-comentar">
          <textarea
            rows={2}
            placeholder="Quer pedir um ajuste? Escreva aqui."
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <button type="button" className="apr-botao-texto" onClick={comentar} disabled={enviando || !texto.trim()}>
            {enviando ? 'Enviando…' : 'Enviar comentário'}
          </button>
        </div>

        {erro && <p className="apr-erro">{erro}</p>}

        <button type="button" className="apr-botao-aprovar" onClick={aprovar} disabled={aprovando}>
          {aprovando ? 'Aprovando…' : 'Aprovar'}
        </button>
      </div>
    </article>
  )
}

export default function PaginaAprovacao({ token }) {
  const [estado, setEstado] = useState('carregando') // carregando | ok | invalido | erro
  const [dados, setDados] = useState(null)
  const [aprovadosAgora, setAprovadosAgora] = useState([])
  const [nome, setNome] = useState(() => {
    try { return localStorage.getItem('apr-nome') || '' } catch { return '' }
  })
  const [perguntandoNome, setPerguntandoNome] = useState(false)

  async function carregar() {
    if (!configurado) { setEstado('erro'); return }
    const { data, error } = await supabase.rpc('aprovacao_quadro', { p_token: token })
    if (error) { setEstado('erro'); return }
    if (!data) { setEstado('invalido'); return }
    setDados(data)
    setEstado('ok')
  }

  useEffect(() => { carregar() }, [token]) // eslint-disable-line

  useEffect(() => {
    if (estado === 'ok' && !nome) setPerguntandoNome(true)
  }, [estado]) // eslint-disable-line

  function salvarNome(valor) {
    const v = valor.trim()
    setNome(v)
    try { localStorage.setItem('apr-nome', v) } catch {}
    setPerguntandoNome(false)
  }

  function aoAprovar(id) {
    setAprovadosAgora((a) => [...a, id])
  }

  if (estado === 'carregando') {
    return <Casca><p className="apr-vazio">Carregando…</p></Casca>
  }
  if (estado === 'invalido') {
    return (
      <Casca>
        <p className="apr-vazio">
          Este link de aprovação não é válido ou expirou.<br />
          Fale com a sua agência para receber o link atualizado.
        </p>
      </Casca>
    )
  }
  if (estado === 'erro') {
    return (
      <Casca>
        <p className="apr-vazio">Não conseguimos carregar agora. Atualize a página em instantes.</p>
      </Casca>
    )
  }

  const pendentes = (dados.pendentes || []).filter((p) => !aprovadosAgora.includes(p.id))
  const aprovados = [
    ...(dados.aprovados || []),
    ...(dados.pendentes || []).filter((p) => aprovadosAgora.includes(p.id)),
  ]

  return (
    <Casca nomeCliente={dados.cliente?.nome}>
      {perguntandoNome && (
        <div className="apr-nome-caixa">
          <span>Como podemos te chamar? (aparece nos seus comentários)</span>
          <PerguntaNome aoSalvar={salvarNome} />
        </div>
      )}

      <ExemploFeed nomeCliente={dados.cliente?.nome} pendentes={pendentes} aprovados={aprovados} />

      {pendentes.length === 0 ? (
        <p className="apr-vazio">Nenhuma peça aguardando a sua aprovação no momento. ✦</p>
      ) : (
        <div className="apr-lista">
          {pendentes.map((p) => (
            <CartaoPeca key={p.id} token={token} peca={p} nomeCliente={nome} aoAprovar={aoAprovar} />
          ))}
        </div>
      )}

      {aprovados.length > 0 && (
        <section className="apr-aprovados">
          <h2>Já aprovadas</h2>
          <div className="apr-aprovados-grade">
            {aprovados.map((p) => (
              <div className="apr-mini" key={p.id}>
                <Galeria midias={p.midias} />
                <div className="apr-mini-info">
                  {p.formato && <span className="apr-selo apr-selo-claro">{FORMATOS[p.formato] || p.formato}</span>}
                  <span className="apr-mini-ok">✓ Aprovada</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </Casca>
  )
}

function PerguntaNome({ aoSalvar }) {
  const [v, setV] = useState('')
  return (
    <form className="apr-nome-form" onSubmit={(e) => { e.preventDefault(); aoSalvar(v) }}>
      <input type="text" value={v} onChange={(e) => setV(e.target.value)} placeholder="Seu nome" autoFocus />
      <button type="submit" className="apr-botao-texto">Pronto</button>
    </form>
  )
}

// ------- Casca visual (identidade B Mídia) -------
function Casca({ children, nomeCliente }) {
  return (
    <div className="apr-pagina">
      <EstiloAprovacao />
      <header className="apr-topo">
        <div className="apr-marca">B&nbsp;Mídia</div>
        <div className="apr-sub">Aprovação de conteúdo</div>
        {nomeCliente && <div className="apr-cliente">{nomeCliente}</div>}
      </header>
      <main className="apr-conteudo">{children}</main>
      <footer className="apr-rodape">Feito com intenção por B Mídia.</footer>
    </div>
  )
}

function EstiloAprovacao() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Questrial&family=Alice&display=swap');

      .apr-pagina {
        --tinta: #040022;
        --cinza: #C2C2C2;
        --cinza-claro: #E1E1E1;
        --fundo: #FAFAFC;
        --branco: #FFFFFF;
        min-height: 100vh;
        background: var(--fundo);
        color: var(--tinta);
        font-family: 'Questrial', system-ui, sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      .apr-pagina * { box-sizing: border-box; }

      .apr-topo {
        text-align: center;
        padding: 40px 20px 28px;
        border-bottom: 1px solid var(--cinza-claro);
      }
      .apr-marca {
        font-family: 'Alice', Georgia, serif;
        font-size: 26px; letter-spacing: 0.04em; color: var(--tinta);
      }
      .apr-sub {
        margin-top: 6px; font-size: 12px; letter-spacing: 0.28em;
        text-transform: uppercase; color: var(--cinza);
      }
      .apr-cliente {
        margin-top: 14px; font-family: 'Alice', Georgia, serif;
        font-size: 17px; color: var(--tinta);
      }

      .apr-conteudo { max-width: 560px; margin: 0 auto; padding: 28px 16px 48px; }

      .apr-vazio {
        text-align: center; color: var(--cinza); font-size: 15px;
        line-height: 1.7; padding: 56px 12px;
      }

      .apr-nome-caixa {
        background: var(--branco); border: 1px solid var(--cinza-claro);
        border-radius: 14px; padding: 18px; margin-bottom: 24px; font-size: 14px;
      }
      .apr-nome-caixa > span { color: var(--tinta); display: block; margin-bottom: 10px; }
      .apr-nome-form { display: flex; gap: 8px; }
      .apr-nome-form input {
        flex: 1; padding: 10px 12px; border: 1px solid var(--cinza-claro);
        border-radius: 10px; font-family: inherit; font-size: 15px; color: var(--tinta);
      }
      .apr-nome-form input:focus { outline: none; border-color: var(--tinta); }

      .apr-lista { display: flex; flex-direction: column; gap: 28px; }

      .apr-cartao {
        background: var(--branco); border: 1px solid var(--cinza-claro);
        border-radius: 18px; overflow: hidden; box-shadow: 0 1px 2px rgba(4,0,34,0.04);
      }

      /* A arte aparece no tamanho dela, como vai ao feed, sem faixa colorida em volta */
      .apr-galeria { position: relative; background: var(--branco); overflow: hidden; width: 100%; }
      .apr-trilho {
        display: flex; flex-wrap: nowrap; align-items: flex-start; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; width: 100%;
      }
      .apr-trilho::-webkit-scrollbar { display: none; }
      .apr-slide { flex: 0 0 100%; min-width: 100%; scroll-snap-align: center; }
      .apr-slide img, .apr-slide video { width: 100%; height: auto; display: block; }
      .apr-slide video { max-height: 80vh; background: #000; }
      .apr-sem-midia {
        aspect-ratio: 4 / 5; display: flex; align-items: center; justify-content: center;
        color: var(--cinza); font-size: 14px; background: #F1F2F6;
      }

      /* Exemplo de feed: grade como o perfil do Instagram */
      .apr-feed {
        background: var(--branco); border: 1px solid var(--cinza-claro); border-radius: 18px;
        padding: 18px 0 0; margin-bottom: 28px; overflow: hidden;
      }
      .apr-feed-topo { padding: 0 18px; }
      .apr-feed-topo h2 { font-family: 'Alice', Georgia, serif; font-weight: 400; font-size: 18px; margin: 0; color: var(--tinta); }
      .apr-feed-topo p { margin: 4px 0 0; font-size: 13px; color: #6b6880; line-height: 1.5; }
      .apr-feed-perfil { display: flex; align-items: center; gap: 12px; padding: 16px 18px 14px; }
      .apr-feed-avatar {
        flex: none; width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center;
        background: var(--tinta); color: #fff; font-family: 'Alice', Georgia, serif; font-size: 20px;
        box-shadow: 0 0 0 2px var(--branco), 0 0 0 4px var(--cinza-claro);
      }
      .apr-feed-nome { font-size: 15px; color: var(--tinta); font-weight: 600; }
      .apr-feed-abas { display: flex; justify-content: center; border-top: 1px solid var(--cinza-claro); }
      .apr-feed-abas span { padding: 10px 0; border-top: 1px solid var(--tinta); margin-top: -1px; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--tinta); }
      .apr-feed-grade { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
      .apr-feed-item {
        position: relative; aspect-ratio: 3 / 4; padding: 0; border: none; cursor: pointer;
        background: #F1F2F6; overflow: hidden; display: block;
      }
      .apr-feed-item img, .apr-feed-item video { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
      .apr-feed-item:focus-visible { outline: 2px solid var(--tinta); outline-offset: -2px; }
      .apr-feed-selo {
        position: absolute; left: 6px; top: 6px; padding: 2px 8px; border-radius: 999px;
        background: rgba(255,255,255,0.92); color: var(--tinta); font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase;
      }
      .apr-feed-selo.is-aprovada { background: rgba(4,0,34,0.72); color: #fff; }
      .apr-feed-icone {
        position: absolute; right: 6px; top: 6px; width: 18px; height: 18px; color: #fff;
        filter: drop-shadow(0 1px 2px rgba(0,0,0,0.5));
      }
      .apr-feed-vazio { aspect-ratio: 3 / 4; background: #F6F7FA; }

      /* Prévia do post: janela por cima da página */
      .apr-previa-fundo {
        position: fixed; inset: 0; z-index: 50; background: rgba(4,0,34,0.6);
        display: flex; align-items: center; justify-content: center; padding: 16px;
        animation: apr-aparece .15s ease-out;
      }
      @keyframes apr-aparece { from { opacity: 0; } }
      .apr-previa {
        width: 100%; max-width: 470px; max-height: calc(100dvh - 32px);
        background: var(--branco); border-radius: 14px; overflow: hidden;
        display: flex; flex-direction: column; box-shadow: 0 20px 60px rgba(4,0,34,0.35);
      }
      .apr-previa-topo {
        flex: none; display: flex; align-items: center; gap: 10px; padding: 10px 12px;
        border-bottom: 1px solid var(--cinza-claro);
      }
      .apr-previa-avatar { width: 32px; height: 32px; font-size: 14px; box-shadow: none; }
      .apr-previa-topo .apr-feed-nome { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
      .apr-previa-situacao {
        font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; padding: 3px 9px;
        border-radius: 999px; background: var(--cinza-claro); color: var(--tinta);
      }
      .apr-previa-situacao.is-aprovada { background: var(--tinta); color: #fff; }
      .apr-previa-fechar {
        flex: none; width: 34px; height: 34px; border: none; background: none; cursor: pointer;
        font-size: 26px; line-height: 1; color: var(--tinta); border-radius: 50%;
      }
      .apr-previa-fechar:hover { background: #F1F2F6; }
      .apr-previa-rolagem { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
      .apr-previa .apr-slide img { max-height: 70dvh; object-fit: contain; background: var(--branco); }
      .apr-previa-texto { padding: 12px 16px 16px; }
      .apr-previa-texto .apr-legenda { margin: 0; font-size: 14px; }
      .apr-previa-texto .apr-prazo { margin: 10px 0 0; }
      .apr-previa-sem-legenda { margin: 0; font-size: 13px; color: var(--cinza); }
      .apr-previa-rodape { flex: none; padding: 0 16px 16px; }
      .apr-previa-rodape .apr-botao-aprovar { margin-top: 0; }

      /* Setas e contador do carrossel */
      .apr-seta {
        position: absolute; top: 50%; z-index: 2; transform: translateY(-50%);
        width: 32px; height: 32px; border-radius: 50%; border: none; cursor: pointer;
        background: rgba(255,255,255,0.9); color: var(--tinta); font-size: 22px; line-height: 1;
        display: grid; place-items: center; padding: 0 0 3px; box-shadow: 0 1px 4px rgba(0,0,0,0.25);
      }
      .apr-seta-esq { left: 10px; }
      .apr-seta-dir { right: 10px; }
      .apr-contador {
        position: absolute; top: 10px; right: 10px; z-index: 2; padding: 3px 9px; border-radius: 999px;
        background: rgba(4,0,34,0.7); color: #fff; font-size: 12px;
      }
      .apr-cartao.is-destacado { box-shadow: 0 0 0 3px var(--tinta); transition: box-shadow .3s; }
      .apr-pontos {
        position: absolute; bottom: 12px; left: 0; right: 0;
        display: flex; justify-content: center; gap: 6px;
      }
      .apr-pontos span {
        width: 6px; height: 6px; border-radius: 50%;
        background: rgba(255,255,255,0.45); transition: background .2s;
      }
      .apr-pontos span.is-ativo { background: #fff; }

      .apr-corpo { padding: 20px; }
      .apr-cabeca { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .apr-selo {
        font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase;
        color: var(--tinta); background: var(--cinza-claro); padding: 4px 10px; border-radius: 999px;
      }
      .apr-selo-claro { background: #EEF0F6; }
      .apr-prazo { font-size: 12px; color: var(--cinza); }

      .apr-titulo {
        font-family: 'Alice', Georgia, serif; font-weight: 400; font-size: 18px;
        margin: 14px 0 0; color: var(--tinta);
      }
      .apr-legenda {
        white-space: pre-wrap; line-height: 1.65; font-size: 15px; color: #1b1733; margin: 12px 0 0;
      }

      .apr-comentarios { margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }
      .apr-comentario { background: #F4F5F9; border-radius: 10px; padding: 10px 12px; font-size: 14px; }
      .apr-comentario.is-cliente { background: #EAEEF7; }
      .apr-comentario-autor { font-size: 12px; color: var(--cinza); display: block; margin-bottom: 2px; }
      .apr-comentario p { margin: 0; line-height: 1.5; }

      .apr-acao-comentar { margin-top: 16px; }
      .apr-acao-comentar textarea {
        width: 100%; border: 1px solid var(--cinza-claro); border-radius: 10px;
        padding: 10px 12px; font-family: inherit; font-size: 15px; resize: vertical; color: var(--tinta);
      }
      .apr-acao-comentar textarea:focus { outline: none; border-color: var(--tinta); }

      .apr-botao-texto {
        margin-top: 8px; background: none; border: none; cursor: pointer;
        font-family: inherit; font-size: 13px; color: var(--tinta);
        text-decoration: underline; text-underline-offset: 3px; padding: 4px 0;
      }
      .apr-botao-texto:disabled { color: var(--cinza); cursor: default; text-decoration: none; }

      .apr-botao-aprovar {
        margin-top: 18px; width: 100%; padding: 15px; background: var(--tinta); color: #fff;
        border: none; border-radius: 12px; font-family: inherit; font-size: 15px;
        letter-spacing: 0.04em; cursor: pointer; transition: opacity .15s;
      }
      .apr-botao-aprovar:hover { opacity: 0.9; }
      .apr-botao-aprovar:disabled { opacity: 0.5; cursor: default; }

      .apr-erro { color: #b4423a; font-size: 13px; margin: 10px 0 0; }

      .apr-aprovados { margin-top: 44px; }
      .apr-aprovados h2 {
        font-family: 'Alice', Georgia, serif; font-weight: 400; font-size: 15px;
        letter-spacing: 0.02em; color: var(--cinza); text-transform: none;
        border-top: 1px solid var(--cinza-claro); padding-top: 24px; margin: 0 0 16px;
      }
      .apr-aprovados-grade { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
      .apr-mini {
        background: var(--branco); border: 1px solid var(--cinza-claro);
        border-radius: 12px; overflow: hidden;
      }
      .apr-mini .apr-galeria { border-radius: 0; }
      .apr-aprovados-grade { align-items: start; }
      .apr-mini-info { padding: 8px 10px; display: flex; align-items: center; justify-content: space-between; }
      .apr-mini-ok { font-size: 12px; color: #4A6FA5; }

      .apr-rodape {
        text-align: center; font-size: 12px; color: var(--cinza);
        padding: 28px 16px 40px; letter-spacing: 0.02em;
      }

      @media (max-width: 420px) {
        .apr-aprovados-grade { grid-template-columns: 1fr; }
      }
    `}</style>
  )
}
