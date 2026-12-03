import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { deISO, formatarData, formatarHora, hojeISO, paraISO, situacaoPrazo, situacaoTarefa } from '../lib/datas'
import { PRIORIDADES } from '../lib/cores'
import { buscarMeta, competenciaDe, fechadoNoMes, ritmoEsperado } from '../lib/metas'
import BarraMeta from '../components/BarraMeta'
import Icone from '../components/Icone'
import LegendaTarefas from '../components/LegendaTarefas'
import { SIGNIFICADO_STATUS, STATUS, emPosVenda, encerrado, precisaContatar } from './prospeccao/comum'
import { situacaoContrato } from './gestao/Contratos'
import { situacaoDocumento } from './gestao/Documentos'
import { seloVencimento } from './gestao/Obrigacoes'

const emDias = (dias) => {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  return paraISO(d)
}

function TarefasAgencia({ clientes }) {
  const [tarefas, setTarefas] = useState(null)

  useEffect(() => {
    supabase.from('tarefas').select('id, prazo, cliente_id').is('concluida_em', null)
      .then(({ data }) => setTarefas(data || []))
  }, [])

  if (!tarefas) return <section className="cartao secao"><h2>Tarefas da agência</h2><p className="texto-suave">Carregando…</p></section>

  const hoje = hojeISO()
  const semana = emDias(7)
  const atrasadas = tarefas.filter((t) => t.prazo && t.prazo < hoje).length
  const deHoje = tarefas.filter((t) => t.prazo === hoje).length
  const proximas = tarefas.filter((t) => t.prazo && t.prazo > hoje && t.prazo <= semana).length

  const porCliente = Object.values(tarefas.reduce((acc, t) => {
    const c = (acc[t.cliente_id] ||= { id: t.cliente_id, abertas: 0, atrasadas: 0 })
    c.abertas++
    if (t.prazo && t.prazo < hoje) c.atrasadas++
    return acc
  }, {}))
    .sort((a, b) => b.atrasadas - a.atrasadas || b.abertas - a.abertas)
    .slice(0, 5)
  const maior = Math.max(1, ...porCliente.map((c) => c.abertas))

  return (
    <section className="cartao secao">
      <h2>Tarefas da agência</h2>
      <div className="contagens">
        <div className={`contagem ${atrasadas ? 'alerta-contagem' : ''}`}><strong>{atrasadas}</strong><span>atrasada{atrasadas === 1 ? '' : 's'}</span></div>
        <div className="contagem"><strong>{deHoje}</strong><span>vence{deHoje === 1 ? '' : 'm'} hoje</span></div>
        <div className="contagem"><strong>{proximas}</strong><span>nos próximos 7 dias</span></div>
      </div>

      {porCliente.length === 0 ? (
        <p className="texto-suave">Nenhuma tarefa em aberto. Tudo em dia!</p>
      ) : (
        <>
          <h3 className="subtitulo-painel">Clientes com mais pendências</h3>
          <ul className="lista-pendencias">
            {porCliente.map((c) => {
              const cliente = clientes[c.id]
              return (
                <li key={c.id}>
                  <Link to={`/clientes/${c.id}/tarefas`}>
                    <span className="pendencia-nome">
                      <span className="ponto" style={{ background: cliente?.cor || 'var(--texto-suave)' }} />
                      {cliente?.nome || 'Cliente'}
                    </span>
                    <span className="texto-suave pendencia-qtd">
                      {c.abertas} em aberto{c.atrasadas > 0 && <b className="atrasado"> · {c.atrasadas} atrasada{c.atrasadas === 1 ? '' : 's'}</b>}
                    </span>
                  </Link>
                  <div className="barra-proporcao"><span style={{ width: `${(c.abertas / maior) * 100}%`, background: cliente?.cor || 'var(--texto-suave)' }} /></div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

// ── Por onde começar: as tarefas em aberto numa ordem só, da mais urgente para a menos ──
// Pontos pelo prazo (atrasada > hoje > amanhã > esta semana) somados aos da prioridade.
// Assim uma tarefa urgente sem prazo passa à frente de uma comum que vence daqui a 5 dias.
const PONTOS_PRIORIDADE = { urgente: 45, alta: 25, media: 5, baixa: 0 }
const MOSTRAR_URGENTES = 7
const CHAVE_SO_MINHAS = 'compasso-urgentes-so-minhas'

function diasAte(prazo) {
  const hoje = deISO(hojeISO())
  return Math.round((deISO(prazo) - hoje) / 86400000)
}

function avaliarUrgencia(t) {
  const dias = t.prazo ? diasAte(t.prazo) : null
  let pontos = 0
  let motivo = 'Sem prazo'
  let faixa = 'semana'
  if (dias !== null) {
    if (dias < 0) { pontos = 100 + Math.min(-dias, 30); motivo = `Atrasada há ${-dias} dia${dias === -1 ? '' : 's'}`; faixa = 'agora' }
    else if (dias === 0) { pontos = 90; motivo = 'Vence hoje'; faixa = 'hoje' }
    else if (dias === 1) { pontos = 70; motivo = 'Vence amanhã' }
    else if (dias <= 3) { pontos = 55; motivo = `Vence em ${dias} dias` }
    else if (dias <= 7) { pontos = 40; motivo = `Vence ${formatarData(t.prazo, { weekday: 'short', day: 'numeric' })}` }
    else { pontos = 10; motivo = `Vence ${formatarData(t.prazo)}` }
  }
  pontos += PONTOS_PRIORIDADE[t.prioridade] || 0
  if (t.prioridade === 'urgente' && faixa === 'semana') faixa = 'agora'
  // Só entra o que vence em até 7 dias ou foi marcado como alta/urgente
  const entra = (dias !== null && dias <= 7) || ['alta', 'urgente'].includes(t.prioridade)
  return { ...t, pontos, motivo, faixa, entra }
}

const FAIXAS = {
  agora: 'Faça primeiro',
  hoje: 'Ainda hoje',
  semana: 'Na sequência',
}

function lerSoMinhas() {
  try { return localStorage.getItem(CHAVE_SO_MINHAS) === '1' } catch { return false }
}

function PorOndeComecar({ usuarioId }) {
  const [tarefas, setTarefas] = useState(null)
  const [soMinhas, setSoMinhas] = useState(lerSoMinhas)
  const [verTodas, setVerTodas] = useState(false)

  useEffect(() => {
    supabase.from('tarefas')
      .select('id, titulo, prazo, prioridade, responsavel_id, cliente_id, clientes(nome, cor)')
      .is('concluida_em', null)
      .then(({ data }) => setTarefas(data || []))
  }, [])

  function alternarSoMinhas() {
    const novo = !soMinhas
    setSoMinhas(novo)
    try { localStorage.setItem(CHAVE_SO_MINHAS, novo ? '1' : '0') } catch { /* sem armazenamento: só vale nesta visita */ }
  }

  if (!tarefas) return <section className="cartao secao"><h2>Por onde começar</h2><p className="texto-suave">Carregando…</p></section>

  const ordenadas = tarefas
    .filter((t) => !soMinhas || t.responsavel_id === usuarioId)
    .map(avaliarUrgencia)
    .filter((t) => t.entra)
    .sort((a, b) => b.pontos - a.pontos || (a.prazo || '9').localeCompare(b.prazo || '9') || a.titulo.localeCompare(b.titulo))
  const visiveis = verTodas ? ordenadas : ordenadas.slice(0, MOSTRAR_URGENTES)

  const contagem = (faixa) => ordenadas.filter((t) => t.faixa === faixa).length
  const resumo = [
    { faixa: 'agora', qtd: contagem('agora'), texto: 'para já' },
    { faixa: 'hoje', qtd: contagem('hoje'), texto: 'para hoje' },
    { faixa: 'semana', qtd: contagem('semana'), texto: 'na sequência' },
  ].filter((r) => r.qtd > 0)
  const [primeira, ...demais] = visiveis

  return (
    <section className="cartao secao por-onde-comecar">
      <div className="comecar-topo">
        <div>
          <h2>Por onde começar</h2>
          <p className="texto-suave urgentes-explica">Uma de cada vez, de cima para baixo.</p>
        </div>
        <label className={`alternar-minhas ${soMinhas ? 'ligado' : ''}`}>
          <input type="checkbox" checked={soMinhas} onChange={alternarSoMinhas} />
          <span className="alternar-trilho"><span /></span>
          Só as minhas
        </label>
      </div>

      {resumo.length > 0 && (
        <div className="resumo-urgencia">
          {resumo.map((r) => (
            <span key={r.faixa} className={`chip-urgencia urgente-${r.faixa}`}><i />{r.qtd} {r.texto}</span>
          ))}
        </div>
      )}

      {ordenadas.length === 0 ? (
        <div className="comecar-vazio">
          <Icone nome="confirmar" tamanho={22} />
          <p>Nada vence nos próximos 7 dias e não há tarefa alta ou urgente. Pode escolher com calma.</p>
        </div>
      ) : (
        <>
          <Link to={`/clientes/${primeira.cliente_id}/tarefas?tarefa=${primeira.id}`} className={`tarefa-destaque urgente-${primeira.faixa}`}>
            <span className="destaque-numero">1</span>
            <span className="destaque-texto">
              <span className="destaque-sobre">Comece por aqui</span>
              <strong className="destaque-titulo">{primeira.titulo}</strong>
              <DetalhesUrgencia t={primeira} />
            </span>
            <span className="destaque-seta"><Icone nome="avancar" tamanho={20} /></span>
          </Link>

          {demais.length > 0 && (
            <div className="quadros-urgencia">
              {Object.entries(FAIXAS).map(([faixa, nome]) => {
                const daFaixa = demais.map((t, i) => ({ ...t, numero: i + 2 })).filter((t) => t.faixa === faixa)
                return (
                  <div key={faixa} className={`quadro-urgencia urgente-${faixa}`}>
                    <div className="quadro-urgencia-topo">
                      <span className="faixa-urgencia">{nome}</span>
                      <span className="quadro-urgencia-qtd">{daFaixa.length}</span>
                    </div>
                    {daFaixa.length === 0 ? (
                      <p className="texto-suave quadro-urgencia-vazio">Nada aqui.</p>
                    ) : (
                      <ol className="lista-quadro-urgencia">
                        {daFaixa.map((t) => (
                          <li key={t.id}>
                            <Link to={`/clientes/${t.cliente_id}/tarefas?tarefa=${t.id}`}>
                              <span className="urgente-numero">{t.numero}</span>
                              <span className="urgente-texto">
                                <span className="urgente-titulo">{t.titulo}</span>
                                <DetalhesUrgencia t={t} />
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
      {ordenadas.length > MOSTRAR_URGENTES && (
        <button className="botao botao-secundario botao-pequeno ver-todas" onClick={() => setVerTodas(!verTodas)}>
          {verTodas ? 'Mostrar só as primeiras' : `Ver todas (${ordenadas.length})`}
        </button>
      )}
    </section>
  )
}

function DetalhesUrgencia({ t }) {
  return (
    <span className="urgente-detalhes">
      <span className="urgente-cliente">
        <i className="ponto" style={{ background: t.clientes?.cor || 'var(--texto-suave)' }} />
        {t.clientes?.nome}
      </span>
      <span className="urgente-motivo">{t.motivo}</span>
      {['alta', 'urgente'].includes(t.prioridade) && (
        <span className={`selo-prioridade prioridade-${t.prioridade}`}>{PRIORIDADES[t.prioridade]}</span>
      )}
    </span>
  )
}

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

// Domingo a sábado da semana de hoje, deslocada em "semanas"
function diasDaSemana(semanas) {
  const inicio = new Date()
  inicio.setDate(inicio.getDate() - inicio.getDay() + semanas * 7)
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(inicio)
    d.setDate(d.getDate() + i)
    return paraISO(d)
  })
}

// Calendário da semana com todos os clientes: eventos e prazos de tarefas
// (inclusive as concluídas), coloridos pela situação de cada tarefa
function AgendaSemana({ clientes }) {
  const [semana, setSemana] = useState(0)
  const [itens, setItens] = useState(null)
  const dias = diasDaSemana(semana)
  const hoje = hojeISO()

  useEffect(() => {
    const [primeiro, , , , , , ultimo] = diasDaSemana(semana)
    setItens(null)
    supabase.from('calendario_itens').select('*')
      .gte('dia', primeiro).lte('dia', ultimo)
      .order('dia').order('dia_inteiro', { ascending: false }).order('inicio')
      .then(({ data }) => setItens(data || []))
  }, [semana])

  const porDia = (itens || []).reduce((acc, i) => {
    (acc[i.dia] ||= []).push(i)
    return acc
  }, {})

  const titulo = `${formatarData(dias[0], { day: 'numeric', month: 'short' })} a ${formatarData(dias[6], { day: 'numeric', month: 'short', year: 'numeric' })}`

  return (
    <section className="cartao secao agenda-semana">
      <div className="agenda-topo">
        <h2>Agenda da semana</h2>
        <div className="navegacao-mes">
          <button className="botao-icone" onClick={() => setSemana(semana - 1)} aria-label="Semana anterior"><Icone nome="voltar" /></button>
          <span className="agenda-periodo">{titulo}</span>
          <button className="botao-icone" onClick={() => setSemana(semana + 1)} aria-label="Próxima semana"><Icone nome="avancar" /></button>
          {semana !== 0 && <button className="botao botao-secundario botao-pequeno" onClick={() => setSemana(0)}>Esta semana</button>}
        </div>
        <LegendaTarefas />
      </div>

      <div className="grade-semana-rolagem">
        <div className="grade-semana">
          {dias.map((dia, i) => (
            <div key={dia} className={`semana-dia ${dia === hoje ? 'hoje' : ''}`}>
              <div className="semana-dia-topo">
                <span>{DIAS_SEMANA[i]}</span>
                <strong className="dia-numero-semana">{Number(dia.slice(8))}</strong>
              </div>
              {(porDia[dia] || []).map((item) => {
                const cliente = clientes[item.cliente_id]
                const tarefa = item.origem === 'tarefa'
                const para = tarefa
                  ? `/clientes/${item.cliente_id}/tarefas?tarefa=${item.id}`
                  : `/clientes/${item.cliente_id}/calendario`
                return (
                  <Link
                    key={`${item.origem}-${item.id}`}
                    to={para}
                    className={`item-agenda item-semana item-${item.origem} ${tarefa ? `tarefa-${situacaoTarefa(item.dia, item.concluida)}` : ''}`}
                    title={`${item.titulo} · ${cliente?.nome || ''}`}
                  >
                    <span className="item-semana-titulo">
                      {!tarefa && !item.dia_inteiro && <b>{formatarHora(item.inicio)}</b>}
                      {item.titulo}
                    </span>
                    <span className="item-semana-cliente">
                      <i className="ponto" style={{ background: cliente?.cor || 'var(--texto-suave)' }} />
                      {cliente?.nome}
                    </span>
                  </Link>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      {itens?.length === 0 && <p className="texto-suave">Nada marcado nesta semana.</p>}
    </section>
  )
}

function SemMeta({ para }) {
  return <p className="texto-suave">Sem meta definida. <Link to={para}>Definir meta</Link></p>
}

// Só a leitura "perto ou longe", sem nenhum valor
function ResumoProspeccao() {
  const [dados, setDados] = useState(null)

  useEffect(() => {
    const mes = competenciaDe()
    Promise.all([
      supabase.from('prospects').select('id, empresa, status, etapa, valor_fechado, proximo_contato, proximo_passo, pos_venda_motivo').is('valor_fechado', null),
      buscarMeta('prospeccao', mes),
      fechadoNoMes(mes),
      supabase.from('prospects').select('id, empresa, etapa, valor_fechado, proximo_contato, proximo_passo, pos_venda_motivo').not('pos_venda_motivo', 'is', null),
    ]).then(([{ data }, meta, fechado, { data: posVenda }]) => setDados({
      abertos: (data || []).filter((p) => !encerrado(p) && !emPosVenda(p) && p.status !== 'possivel'),
      posVenda: posVenda || [],
      meta,
      fechado,
    }))
  }, [])

  if (!dados) return null
  const total = dados.abertos.length
  const contatar = [...dados.abertos, ...dados.posVenda].filter(precisaContatar).sort((a, b) => a.proximo_contato.localeCompare(b.proximo_contato))

  return (
    <section className="cartao secao">
      <div className="linha-topo"><h2>Comercial</h2><Link to="/comercial" className="botao-link">Abrir</Link></div>
      <h3 className="subtitulo-painel">Fechamentos do mês</h3>
      {dados.meta
        ? <BarraMeta atual={dados.fechado} meta={Number(dados.meta.valor)} esperado={ritmoEsperado(competenciaDe())} />
        : <SemMeta para="/comercial" />}

      <h3 className="subtitulo-painel">Preciso contatar</h3>
      {contatar.length === 0 ? (
        <p className="texto-suave">Nenhum retorno para hoje.</p>
      ) : (
        <ul className="lista-pendencias lista-contatar">
          {contatar.map((p) => (
            <li key={p.id}>
              <Link to={`/comercial/${p.id}`}>
                <span className="pendencia-nome">{p.empresa}{emPosVenda(p) && <small className="texto-suave"> · pós-venda</small>}</span>
                <span className="texto-suave pendencia-qtd">
                  {p.proximo_passo && <>{p.proximo_passo} · </>}
                  {p.proximo_contato < hojeISO()
                    ? <span className="atrasado">atrasado desde {formatarData(p.proximo_contato)}</span>
                    : 'hoje'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h3 className="subtitulo-painel">Funil em aberto</h3>
      {total === 0 ? (
        <p className="texto-suave">Nenhum prospect em negociação.</p>
      ) : (
        <>
          <div className="funil-barra" role="img" aria-label="Proporção de prospects frios, mornos e quentes">
            {Object.keys(STATUS).filter((s) => s !== 'possivel').map((s) => {
              const qtd = dados.abertos.filter((p) => p.status === s).length
              return qtd > 0 && <span key={s} className={`status-${s}`} style={{ flexGrow: qtd }} />
            })}
          </div>
          <div className="legenda-grafico">
            {Object.entries(STATUS).filter(([s]) => s !== 'possivel').map(([s, nome]) => (
              <span key={s} title={SIGNIFICADO_STATUS[s]}><i className={`amostra status-${s}`} /> {nome}</span>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

function ResumoFinanceiro() {
  const [dados, setDados] = useState(null)

  useEffect(() => {
    const mes = competenciaDe()
    Promise.all([
      supabase.from('fin_resumo_mensal').select('faturamento').eq('competencia', mes).maybeSingle(),
      buscarMeta('financeiro', mes),
    ]).then(([{ data }, meta]) => setDados({ faturamento: Number(data?.faturamento || 0), meta }))
  }, [])

  if (!dados) return null
  return (
    <section className="cartao secao">
      <div className="linha-topo"><h2>Financeiro</h2><Link to="/gestao/financeiro" className="botao-link">Abrir</Link></div>
      <h3 className="subtitulo-painel">Faturamento do mês</h3>
      {dados.meta
        ? <BarraMeta atual={dados.faturamento} meta={Number(dados.meta.valor)} esperado={ritmoEsperado(competenciaDe())} />
        : <SemMeta para="/gestao/financeiro" />}
    </section>
  )
}

// O que precisa de atenção na Gestão (sem valores). Só aparece quando há algo.
function AvisosGestao() {
  const [itens, setItens] = useState(null)

  useEffect(() => {
    async function carregar() {
      await supabase.rpc('gerar_obrigacoes')
      const [{ data: oc }, { data: docs }, { data: cont }] = await Promise.all([
        supabase.from('obrigacao_ocorrencias').select('id, vencimento, obrigacoes(nome, ativo)')
          .eq('status', 'pendente').lte('vencimento', emDias(7)).order('vencimento'),
        supabase.from('documentos').select('id, nome, validade, aviso_dias').not('validade', 'is', null),
        supabase.from('contratos').select('id, nome_cliente, status, fim, renovacao_automatica, aviso_previo_dias, clientes(nome)').eq('status', 'ativo'),
      ])
      const lista = [
        ...(oc || []).filter((o) => o.obrigacoes?.ativo).map((o) => ({
          id: `o-${o.id}`, nome: o.obrigacoes.nome, tipo: 'Obrigação', para: '/gestao/obrigacoes', selo: seloVencimento(o.vencimento),
        })),
        ...(docs || []).map((d) => ({ id: `d-${d.id}`, nome: d.nome, tipo: 'Documento', para: '/gestao/documentos', selo: situacaoDocumento(d) })),
        ...(cont || []).map((c) => ({
          id: `c-${c.id}`, nome: c.clientes?.nome || c.nome_cliente, tipo: 'Contrato', para: '/gestao/contratos', selo: situacaoContrato(c),
        })),
      ].filter((i) => ['vencido', 'pendente'].includes(i.selo.classe))
      // atrasados/vencidos primeiro
      lista.sort((a, b) => (a.selo.classe === 'vencido' ? 0 : 1) - (b.selo.classe === 'vencido' ? 0 : 1))
      setItens(lista)
    }
    carregar()
  }, [])

  if (!itens || itens.length === 0) return null
  const visiveis = itens.slice(0, 6)

  return (
    <section className="cartao secao avisos-gestao">
      <div className="linha-topo">
        <h2><Icone nome="alerta" tamanho={18} /> Gestão: {itens.length === 1 ? '1 item precisa' : `${itens.length} itens precisam`} de atenção</h2>
        <Link to="/gestao" className="botao-link">Abrir</Link>
      </div>
      <ul className="lista-minhas">
        {visiveis.map((i) => (
          <li key={i.id}>
            <Link to={i.para}>
              <span className="minha-tarefa-titulo">{i.nome}</span>
              <span className="texto-suave minha-tarefa-cliente">{i.tipo}</span>
              <span className={`selo-lancamento lanc-${i.selo.classe}`}>{i.selo.texto}</span>
            </Link>
          </li>
        ))}
      </ul>
      {itens.length > visiveis.length && <p className="texto-suave">E mais {itens.length - visiveis.length} na Gestão.</p>}
    </section>
  )
}

function MinhasTarefas({ usuarioId }) {
  const [tarefas, setTarefas] = useState(null)

  useEffect(() => {
    supabase
      .from('tarefas')
      .select('id, titulo, prazo, cliente_id, clientes(nome, cor)')
      .eq('responsavel_id', usuarioId)
      .is('concluida_em', null)
      .order('prazo', { ascending: true, nullsFirst: false })
      .limit(10)
      .then(({ data }) => setTarefas(data || []))
  }, [usuarioId])

  if (!tarefas) return null
  return (
    <section className="cartao secao">
      <h2>Minhas próximas tarefas</h2>
      {tarefas.length === 0 ? (
        <p className="texto-suave">Nenhuma tarefa em aberto com você.</p>
      ) : (
        <ul className="lista-minhas">
          {tarefas.map((t) => {
            const situacao = situacaoPrazo(t.prazo)
            return (
              <li key={t.id}>
                <Link to={`/clientes/${t.cliente_id}/tarefas?tarefa=${t.id}`}>
                  <span className="ponto" style={{ background: t.clientes?.cor || 'var(--texto-suave)' }} />
                  <span className="minha-tarefa-titulo">{t.titulo}</span>
                  <span className="texto-suave minha-tarefa-cliente">{t.clientes?.nome}</span>
                  <span className={`prazo ${situacao}`}>
                    {t.prazo ? (situacao === 'hoje' ? 'Hoje' : formatarData(t.prazo)) : 'Sem prazo'}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function saudacao() {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

export default function Inicio() {
  const { session, perfil, permissoes } = useAuth()
  const primeiroNome = (perfil?.nome || '').split(' ')[0]
  const [clientes, setClientes] = useState({})

  useEffect(() => {
    supabase.from('clientes').select('id, nome, cor')
      .then(({ data }) => setClientes(Object.fromEntries((data || []).map((c) => [c.id, c]))))
  }, [])

  // cria as tarefas da rotina mensal que faltam; se criou alguma, recarrega os painéis
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    supabase.rpc('gerar_rotina_do_mes').then(({ data }) => data > 0 && setVersao((v) => v + 1))
  }, [])

  const metas = permissoes.prospeccao_liberada || permissoes.financeiro_liberado

  return (
    <div className="pagina pagina-larga">
      <header className="pagina-topo">
        <p className="sobretitulo">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1>{saudacao()}{primeiroNome ? `, ${primeiroNome}` : ''}</h1>
      </header>

      <PorOndeComecar key={`urgentes-${versao}`} usuarioId={session.user.id} />

      {permissoes.financeiro_liberado && <AvisosGestao />}

      <AgendaSemana key={`agenda-${versao}`} clientes={clientes} />

      <div className="painel" key={`tarefas-${versao}`}>
        <TarefasAgencia clientes={clientes} />
        <MinhasTarefas usuarioId={session.user.id} />
      </div>

      {metas && (
        <div className="painel">
          {permissoes.prospeccao_liberada && <ResumoProspeccao />}
          {permissoes.financeiro_liberado && <ResumoFinanceiro />}
        </div>
      )}
    </div>
  )
}
