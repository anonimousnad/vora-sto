/* Avisos em pop-up: só o mais relevante para cada pessoa.
   Tarefa nova que alguém passou para você · ligação recebida · demonstrativo para confirmar ·
   vendas fechadas (head: da equipe; STO e diretoria: da empresa). Confere a cada minuto. */
import { tituloPromo } from './titulo.js';
import { atualizarPromocoes, CONQUISTADA } from './promogera.js';
import { sb } from './sb.js';
import { esc } from './ui.js';

const E = { desde: new Date().toISOString(), lig: null, pag: null, vendas: null, dia: null };

function caixa() {
  let c = document.getElementById('avisos');
  if (!c) { c = document.createElement('div'); c.id = 'avisos'; c.setAttribute('aria-live', 'polite'); document.body.appendChild(c); }
  return c;
}
/* ---- central de notificações (sininho): guarda os avisos do dia, por usuário, neste navegador ---- */
let DONO = null;
export const setDonoNotif = (id) => { DONO = id; avisarSino(); };
const hojeL = () => new Date().toLocaleDateString('sv');
const chaveN = () => `sto.notif.${DONO}`;
export function lerNotif() {
  if (!DONO) return [];
  try { const d = JSON.parse(localStorage.getItem(chaveN()) || 'null'); return d && d.dia === hojeL() ? d.itens : []; } catch { return []; }
}
const gravarNotif = (itens) => { try { localStorage.setItem(chaveN(), JSON.stringify({ dia: hojeL(), itens: itens.slice(0, 60) })); } catch { /* sem espaço: ignora */ } avisarSino(); };
export const limparNotif = () => gravarNotif([]);
export const marcarLidas = () => gravarNotif(lerNotif().map((n) => ({ ...n, lida: true })));
export const naoLidas = () => lerNotif().filter((n) => !n.lida).length;
function avisarSino() { const n = naoLidas(); document.querySelectorAll('.sinobd').forEach((b) => { b.textContent = n > 9 ? '9+' : n; b.hidden = !n; }); }

export function aviso(titulo, texto, rota, tipo = '') {
  if (DONO) gravarNotif([{ t: titulo, x: texto || '', r: rota || '', h: new Date().toTimeString().slice(0, 5), tipo, lida: false }, ...lerNotif()]);
  const c = caixa(), el = document.createElement('div');
  el.className = 'aviso ' + tipo;
  el.innerHTML = `<button class="ax" aria-label="Fechar">×</button><b>${esc(titulo)}</b>${texto ? `<span>${esc(texto)}</span>` : ''}`;
  el.addEventListener('click', (ev) => { if (!ev.target.closest('.ax') && rota) location.hash = rota; el.remove(); });
  c.prepend(el); while (c.children.length > 4) c.lastChild.remove();
  setTimeout(() => el.classList.add('sai'), 14e3); setTimeout(() => el.remove(), 14.6e3);
}
const brl = (v) => 'R$ ' + Math.round(+v || 0).toLocaleString('pt-BR');

export async function conferirAvisos(ctx, contarPagamentos) {
  const p = ctx.perfil; if (!p || document.hidden) return;
  const gestor = ['lider', 'admin', 'diretoria'].includes(p.perfil);
  let tq = null;
  if (p.perfil === 'agente' && p.agente_id) tq = sb.from('tarefas').select('titulo, prazo').eq('agente_id', p.agente_id);
  else if (p.perfil !== 'agente') tq = sb.from('tarefas').select('titulo, prazo').eq('para_perfil', p.id);
  const agora = new Date().toISOString();
  const [tar, lig, pag, ven] = await Promise.all([
    tq ? tq.is('recorrencia', null).gt('criado_em', E.desde).neq('criado_por', p.id).then((r) => r.data || [], () => []) : [],
    ['admin', 'lider', 'agente'].includes(p.perfil) && ctx.rota !== 'ligacoes' ? sb.rpc('ligacoes_novas').then((r) => Number(r.data) || 0, () => 0) : 0,
    contarPagamentos(ctx).catch(() => 0),
    gestor ? sb.rpc('vendas_hoje').then((r) => r.data, () => null) : null,
  ]);
  if (p.perfil === 'suporte') {
    // sem nome real fora de Colaboradores: mostra o avatar, se houver
    const { data: ad } = await sb.from('funcionarios').select('avatar').eq('origem', 'formulario').gt('criado_em', E.desde).then((r) => r, () => ({ data: [] }));
    for (const f of (ad || []).slice(0, 3)) aviso('Formulário de admissão recebido', `${f.avatar ? f.avatar + ' enviou' : 'Chegou um formulário com'} os dados. Confira em Funcionários.`, 'funcionarios');
  }
  if (['suporte', 'lider', 'diretoria', 'admin'].includes(p.perfil)) { await feriasDoDia(p); await aniversariosDoDia(p); }
  if (['admin', 'diretoria', 'suporte', 'agente', 'closer', 'lider'].includes(p.perfil)) await atualizarPromocoes().catch(() => {});
  // STO, diretoria, suporte e heads: um aviso por conquista nova (o head só vê as da equipe dele); agente e closer: a própria conquista
  if (['admin', 'diretoria', 'suporte', 'lider'].includes(p.perfil)) await promocoesNovas(p);
  if (['agente', 'closer'].includes(p.perfil)) await minhasConquistas(p);
  if (['agente', 'closer'].includes(p.perfil)) await conquistasDaOperacao(p);
  if (['agente', 'closer'].includes(p.perfil)) await vendasDaOperacao(p);
  if (['agente', 'closer', 'lider'].includes(p.perfil)) await pagamentosSemanais(p);
  if (['financeiro', 'diretoria'].includes(p.perfil)) await contasAVencer(p);
  if (['financeiro', 'diretoria'].includes(p.perfil)) await solicitacoesCaixa(p);
  await notificacoesMinhas();
  E.desde = agora;
  for (const t of tar.slice(0, 3)) aviso('Tarefa nova para você', t.titulo + (t.prazo ? ` · prazo ${t.prazo.slice(8, 10)}/${t.prazo.slice(5, 7)}` : ''), 'tarefas');
  if (tar.length > 3) aviso(`Mais ${tar.length - 3} tarefas novas`, '', 'tarefas');
  if (E.lig != null && lig > E.lig) aviso(lig - E.lig === 1 ? 'Ligação recebida' : `${lig - E.lig} ligações recebidas`, 'Abra em Ligações para ouvir.', 'ligacoes');
  E.lig = lig;
  if (E.pag != null && pag > E.pag) aviso('Demonstrativo para confirmar', 'O financeiro enviou o seu pagamento do mês.', p.perfil === 'agente' ? 'eu' : 'head');
  E.pag = pag;
  if (ven) {
    const dia = new Date().toLocaleDateString('sv');
    if (E.dia !== dia) { E.dia = dia; E.vendas = null; }
    if (E.vendas != null && ven.total > E.vendas) {
      const novas = ven.total - E.vendas, ult = ven.ultimas || [];
      if (novas === 1 && ult[0]) aviso('Venda fechada', `${ult[0].agente}${p.perfil !== 'lider' && ult[0].equipe ? ' · ' + ult[0].equipe : ''} · ${brl(ult[0].valor)}${ult[0].hora ? ' · ' + ult[0].hora : ''}`, 'resultados', 'venda');
      else aviso(`${novas} vendas fechadas`, `${ult.slice(0, Math.min(novas, 3)).map((x) => x.agente).join(', ')}${novas > 3 ? ' e outros' : ''} · hoje: ${ven.total} vendas, ${brl(ven.faturamento)}`, 'resultados', 'venda');
    }
    E.vendas = ven.total;
  }
}

/* caixa: uma vez por dia, contas vencidas e as que vencem até amanhã (Financeiro e Diretoria) */
// solicitações de caixa: a diretoria fica sabendo do pedido novo; o financeiro, da resposta
async function solicitacoesCaixa(p) {
  const dir = p.perfil === 'diretoria';
  const q = sb.from('fin_solicitacoes').select('valor, valor_aprovado, motivo, status');
  const { data } = await (dir ? q.eq('status', 'pendente').gt('solicitado_em', E.desde) : q.in('status', ['aprovada', 'recusada']).gt('decidido_em', E.desde)).then((r) => r, () => ({ data: [] }));
  for (const x of (data || []).slice(0, 3)) {
    if (dir) aviso('Solicitação de caixa', `O financeiro pede ${brl(x.valor)}: ${x.motivo}`, 'caixa');
    else aviso(x.status === 'aprovada' ? 'Solicitação de caixa aprovada' : 'Solicitação de caixa recusada', `${brl(x.status === 'aprovada' ? x.valor_aprovado : x.valor)} · ${x.motivo}`, 'caixa');
  }
}
// notificações gravadas para a pessoa (ex.: advertência e multa por atraso): aparecem uma vez e ficam no sininho
async function notificacoesMinhas() {
  const { data } = await sb.from('notificacoes').select('id, titulo, texto, rota').is('lida_em', null).order('criado_em').limit(10).then((r) => r, () => ({ data: [] }));
  if (!data?.length) return;
  for (const n of data) aviso(n.titulo, n.texto || '', n.rota || '', /ranking da semana|pódio/i.test(n.titulo) ? 'venda' : 'urg');   // pódio: aviso de conquista
  await sb.rpc('notificacoes_lidas', { p_ids: data.map((n) => n.id) }).then(() => {}, () => {});
}
async function contasAVencer(p) {
  if (!umaVezHoje(`sto.vencer.${p.id}`)) return;
  const amanha = new Date(Date.now() + 864e5).toLocaleDateString('sv'), hoje = new Date().toLocaleDateString('sv');
  const { data, error } = await sb.from('fin_lancamentos').select('descricao, valor, vencimento').eq('status', 'previsto').eq('tipo', 'saida').lte('vencimento', amanha).then((r) => r, () => ({ error: true }));
  if (error || !data?.length) return;
  const venc = data.filter((x) => x.vencimento < hoje), prox = data.filter((x) => x.vencimento >= hoje);
  if (venc.length) aviso(`${venc.length} conta${venc.length > 1 ? 's' : ''} vencida${venc.length > 1 ? 's' : ''}`, `${venc.slice(0, 3).map((x) => x.descricao).join(', ')}${venc.length > 3 ? ' e outras' : ''} · ${brl(venc.reduce((s, x) => s + +x.valor, 0))}. Confira em Caixa → A pagar.`, 'caixa');
  if (prox.length) aviso(`${prox.length} conta${prox.length > 1 ? 's' : ''} vence${prox.length > 1 ? 'm' : ''} até amanhã`, `${prox.slice(0, 3).map((x) => x.descricao).join(', ')}${prox.length > 3 ? ' e outras' : ''} · ${brl(prox.reduce((s, x) => s + +x.valor, 0))}.`, 'caixa');
}

/* folha semanal: quando o financeiro marca a promoção como paga, avisa quem recebeu (agente, closer ou head), com som de dinheiro */
async function pagamentosSemanais(p) {
  const k = `sto.pagosem.${p.id}`; let desde = null;
  try { desde = localStorage.getItem(k); } catch { /* ok */ }
  desde ||= new Date(Date.now() - 3 * 864e5).toISOString();   // primeira vez: o que foi pago nos últimos 3 dias
  let q = sb.from('promo_registros').select('valor, pago_em, detalhe, promocoes(nome)').gt('pago_em', desde).order('pago_em');
  q = p.perfil === 'lider' ? q.eq('lideranca_id', p.lideranca_id) : q.eq('agente_id', p.agente_id);
  if (p.perfil === 'lider' ? !p.lideranca_id : !p.agente_id) return;
  const { data, error } = await q.then((r) => r, () => ({ error: true }));
  if (error || !data) return;
  if (data.length) {
    try { localStorage.setItem(k, data[data.length - 1].pago_em); } catch { /* ok */ }
    const tot = data.reduce((s, x) => s + +x.valor, 0), nomes = [...new Set(data.map((x) => x.promocoes?.nome).filter(Boolean))];
    aviso(`Pagamento da folha semanal: ${brl(tot)}`, `${nomes.join(', ')}${data.length > 1 ? ` · ${data.length} promoções` : ''}. O financeiro marcou como pago.`, p.perfil === 'agente' ? 'eu' : 'head', 'venda');
    somDinheiro();
  } else if (!localStorage.getItem(k)) { try { localStorage.setItem(k, desde); } catch { /* ok */ } }
}

/* nome no sistema (sem nome real fora de Colaboradores): agente, conta ou avatar */
const nomeSisF = (f) => f?.agentes?.nome || f?.perfis?.avatar || f?.perfis?.nome || (f?.avatar || '').trim();
const listaNomes = (L, total) => (L.length ? L.slice(0, 4).join(', ') + (total > Math.min(L.length, 4) ? ` e mais ${total - Math.min(L.length, 4)}` : '') : `${total} ${total === 1 ? 'pessoa' : 'pessoas'}`);
const umaVezHoje = (k) => { const hoje = new Date().toLocaleDateString('sv'); try { if (localStorage.getItem(k) === hoje) return false; localStorage.setItem(k, hoje); } catch { /* segue */ } return true; };

/* férias: quem sai hoje e quem volta amanhã (no último dia de férias). Uma vez por dia, para suporte, heads (só a equipe),
   diretoria e STO. */
async function feriasDoDia(p) {
  if (!umaVezHoje(`sto.feriasdia.${p.id}`)) return;
  const hoje = new Date().toLocaleDateString('sv'), sel = 'inicio, fim, funcionarios!inner(avatar, status, agentes(nome), perfis(nome, avatar))';
  const [sai, volta] = await Promise.all([
    sb.from('ferias').select(sel).eq('tipo', 'gozo').eq('status', 'confirmada').eq('inicio', hoje).then((r) => r.data || [], () => []),
    sb.from('ferias').select(sel).eq('tipo', 'gozo').eq('status', 'confirmada').eq('fim', hoje).then((r) => r.data || [], () => []),
  ]);
  const at = (L) => L.filter((x) => x.funcionarios?.status === 'ativo');
  const S = at(sai), V = at(volta);
  if (S.length) aviso(S.length === 1 ? 'Sai de férias hoje' : `${S.length} saem de férias hoje`, `${listaNomes(S.map((x) => nomeSisF(x.funcionarios)).filter(Boolean), S.length)} · volta${S.length === 1 ? '' : 'm'} em ${S.map((x) => { const d = new Date(x.fim + 'T12:00:00'); d.setDate(d.getDate() + 1); return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); }).filter((v, i, a) => a.indexOf(v) === i).join(', ')}.`, 'funcionarios');
  if (V.length) aviso(V.length === 1 ? 'Volta de férias amanhã' : `${V.length} voltam de férias amanhã`, `${listaNomes(V.map((x) => nomeSisF(x.funcionarios)).filter(Boolean), V.length)} ${V.length === 1 ? 'volta' : 'voltam'} amanhã.`, 'funcionarios');
}

/* aniversários do dia: uma vez por dia (STO, suporte, diretoria e heads da equipe) */
async function aniversariosDoDia(p) {
  if (!umaVezHoje(`sto.niverdia.${p.id}`)) return;
  const { data } = await sb.from('funcionarios').select('nascimento, avatar, agentes(nome), perfis(nome, avatar)').eq('status', 'ativo').not('nascimento', 'is', null).then((r) => r, () => ({ data: [] }));
  const md = new Date().toLocaleDateString('sv').slice(5);
  const L = (data || []).filter((f) => String(f.nascimento).slice(5, 10) === md);
  if (L.length) aviso(L.length === 1 ? 'Aniversário hoje' : `${L.length} aniversariantes hoje`, `${listaNomes(L.map(nomeSisF).filter(Boolean), L.length)}. Dê os parabéns!`, 'funcionarios');
}

/* promoções do mês: avisa as conquistas novas (cada uma uma vez) e, no primeiro uso, quantas aguardam validação */
async function promocoesNovas(p) {
  const dest = p.perfil === 'lider' ? 'head' : 'promocoes';
  const mes = new Date().toLocaleDateString('sv').slice(0, 7) + '-01', k = `sto.promovistas.${p.id}`;
  const { data, error } = await sb.from('promo_registros').select('id, status, valor, agente_id, promocoes(nome), agentes(nome), liderancas(nome)').eq('mes_pagamento', mes).then((r) => r, () => ({ error: true }));
  if (error || !data) return;
  let vistos = null; try { vistos = JSON.parse(localStorage.getItem(k) || 'null'); } catch { /* ok */ }
  const ids = data.filter((x) => CONQUISTADA.includes(x.status)).map((x) => x.id);
  try { localStorage.setItem(k, JSON.stringify({ mes, ids })); } catch { /* ok */ }
  if (!vistos || vistos.mes !== mes) {
    const pend = data.filter((x) => x.status === 'validacao' || x.status === 'revisao').length;
    if (pend) aviso(`${pend} ${pend === 1 ? 'promoção aguardando' : 'promoções aguardando'} validação`, 'Confira em Promoções.', dest, 'venda');
    return;
  }
  const novas = data.filter((x) => !vistos.ids.includes(x.id) && CONQUISTADA.includes(x.status));
  for (const x of novas.slice(0, 3)) aviso('Promoção conquistada', `${x.agentes?.nome || x.liderancas?.nome || 'Alguém'} · ${x.promocoes?.nome ? tituloPromo(x.promocoes.nome, x.agente_id) : 'promoção'}${+x.valor ? ' · ' + brl(x.valor) : ''}`, dest, 'venda');
  if (novas.length > 3) aviso(`Mais ${novas.length - 3} promoções conquistadas`, 'Confira em Promoções.', dest, 'venda');
}

/* quem bateu a promoção (agente, closer ou head) recebe o aviso da própria conquista, uma vez cada */
async function minhasConquistas(p) {
  const mes = new Date().toLocaleDateString('sv').slice(0, 7) + '-01', k = `sto.minhaspromos.${p.id}`;
  let q = sb.from('promo_registros').select('id, status, valor, detalhe, agente_id, promocoes(nome)').eq('mes_pagamento', mes).in('status', CONQUISTADA);
  if (p.perfil === 'lider') q = q.not('lideranca_id', 'is', null); else q = q.eq('agente_id', p.agente_id);
  const { data, error } = await q.then((r) => r, () => ({ error: true }));
  if (error || !data) return;
  let vistos = null; try { vistos = JSON.parse(localStorage.getItem(k) || 'null'); } catch { /* ok */ }
  try { localStorage.setItem(k, JSON.stringify({ mes, ids: data.map((x) => x.id) })); } catch { /* ok */ }
  // primeiro uso no mês: avisa só as recentes (ainda em validação); depois, cada conquista nova
  const novas = !vistos || vistos.mes !== mes ? data.filter((x) => x.status === 'carencia') : data.filter((x) => !vistos.ids.includes(x.id));
  for (const x of novas.slice(0, 3)) aviso('Você bateu uma promoção!', `${x.promocoes?.nome ? tituloPromo(x.promocoes.nome, x.agente_id) : 'Promoção'}${+x.valor ? ' · ' + brl(x.valor) : ''}${x.detalhe ? ' · ' + x.detalhe : ''}. Entra em validação.`, p.perfil === 'agente' ? 'eu' : 'head', 'venda');
  if (novas.length > 3) aviso(`Mais ${novas.length - 3} promoções conquistadas`, 'Confira no seu perfil.', p.perfil === 'agente' ? 'eu' : 'head', 'venda');
}

/* conquistas dos colegas (Primeira do dia, Rei/Rainha da semana, Agente imparável e Pote de ouro): todos da operação ficam sabendo.
   Só o nome no sistema, a promoção e a equipe — sem valor. A própria conquista já tem o aviso dela (minhasConquistas). */
// cada venda do dia aparece no topo da tela para agentes e closers (sem valor e sem cliente)
async function vendasDaOperacao(p) {
  const k = `sto.vendasop.${p.id}`, hoje = new Date().toLocaleDateString('sv');
  const { data, error } = await sb.rpc('vendas_hoje_operacao').then((r) => r, () => ({ error: true }));
  if (error || !data) return;
  let vistos = null; try { const v = JSON.parse(localStorage.getItem(k) || 'null'); if (v?.dia === hoje) vistos = v.ids; } catch { /* ok */ }
  try { localStorage.setItem(k, JSON.stringify({ dia: hoje, ids: data.map((x) => x.id) })); } catch { /* ok */ }
  if (!vistos) return;   // primeira conferência do dia neste navegador: não repete as vendas que já aconteceram
  data.filter((x) => !vistos.includes(x.id)).slice(-3).forEach((x, i) => setTimeout(() => faixaVenda(x, p), i * 4500));
}
function faixaVenda(x, p) {
  let c = document.getElementById('vendaop');
  if (!c) { c = document.createElement('div'); c.id = 'vendaop'; c.setAttribute('aria-live', 'polite'); document.body.appendChild(c); }
  const eu = x.agente_id && x.agente_id === p.agente_id, el = document.createElement('div');
  el.className = 'vendaop';
  el.innerHTML = `<span class="vi" aria-hidden="true">★</span><span><b>${eu ? 'Você' : esc(x.agente || 'Alguém')}</b> fez mais uma venda${x.equipe ? ` para a equipe <b>${esc(x.equipe)}</b>` : ''}.</span><button class="vx" aria-label="Fechar">×</button>`;
  el.querySelector('.vx').addEventListener('click', () => el.remove());
  c.prepend(el); while (c.children.length > 2) c.lastChild.remove();
  setTimeout(() => el.classList.add('sai'), 8e3); setTimeout(() => el.remove(), 8.5e3);
  if (DONO) gravarNotif([{ t: 'Venda fechada', x: `${eu ? 'Você' : x.agente || ''} · ${x.equipe || ''}${x.hora ? ' · ' + x.hora : ''}`, r: '', h: new Date().toTimeString().slice(0, 5), tipo: 'venda', lida: false }, ...lerNotif()]);
}
async function conquistasDaOperacao(p) {
  const k = `sto.conqop.${p.id}`;
  const { data, error } = await sb.rpc('conquistas_recentes').then((r) => r, () => ({ error: true }));
  if (error || !data) return;
  let vistos = null; try { vistos = JSON.parse(localStorage.getItem(k) || 'null'); } catch { /* ok */ }
  try { localStorage.setItem(k, JSON.stringify(data.map((x) => x.id))); } catch { /* ok */ }
  const hoje = new Date().toLocaleDateString('sv');
  // primeiro uso: só as de hoje; depois, cada conquista nova
  const novas = data.filter((x) => (vistos ? !vistos.includes(x.id) : String(x.referencia).slice(0, 10) === hoje) && x.agente_id !== p.agente_id);
  const ditos = new Set();
  for (const x of novas) {
    if (ditos.size >= 3) break;
    if (x.tipo === 'pote') {
      const g = 'pote.' + x.referencia + '.' + x.equipe_id; if (ditos.has(g)) continue; ditos.add(g);
      aviso('Pote de ouro!', `A equipe ${x.equipe || ''} ganhou o pote da semana.`, p.perfil === 'agente' ? 'eu' : 'resultados', 'venda');
    } else {
      ditos.add(x.id);
      aviso('Conquista na operação', `${x.agente || 'Alguém'} conquistou ${tituloPromo(x.promocao, x.agente_id)}${x.equipe ? ' · ' + x.equipe : ''}.`, p.perfil === 'agente' ? 'eu' : 'resultados', 'venda');
    }
  }
}

/* som de dinheiro (sintetizado no navegador, sem arquivo): moedas caindo + "plim" */
let _ac = null;
export function somDinheiro() {
  try {
    _ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const tocar = () => {
      const t0 = _ac.currentTime;
      [[1318, 0], [1568, 0.09], [2093, 0.18], [2637, 0.3]].forEach(([f, d], i) => {
        const o = _ac.createOscillator(), g = _ac.createGain();
        o.type = i === 3 ? 'sine' : 'triangle'; o.frequency.setValueAtTime(f, t0 + d);
        g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(i === 3 ? 0.22 : 0.15, t0 + d + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + (i === 3 ? 0.6 : 0.18));
        o.connect(g).connect(_ac.destination); o.start(t0 + d); o.stop(t0 + d + 0.65);
      });
    };
    if (_ac.state === 'suspended') {   // o navegador só libera som depois de um clique: toca no próximo clique
      const uma = () => { _ac.resume().then(tocar); document.removeEventListener('click', uma, true); };
      _ac.resume().then(() => (_ac.state === 'running' ? (document.removeEventListener('click', uma, true), tocar()) : null)).catch(() => {});
      document.addEventListener('click', uma, true);
    } else tocar();
  } catch { /* sem áudio */ }
}

/* Pote de ouro: 1x por dia, o saldo do cofre e quem está em 1º na semana (heads, agentes, diretoria e suporte) */
export async function avisoPote(ctx) {
  const p = ctx.perfil; if (!p || !['lider', 'agente', 'diretoria', 'suporte', 'admin'].includes(p.perfil)) return;
  const k = `sto.pote.${p.id}.${new Date().toLocaleDateString('sv')}`;
  try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch { return; }   // marca antes, para não repetir
  const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const { data: P } = await sb.rpc('pote_semana', { p_seg: d.toLocaleDateString('sv') });
  if (!P || !P.semana) { try { localStorage.removeItem(k); } catch { /* ok */ } return; }
  const lider = (P.equipes || [])[0], min = +P.parametros?.minimo || 50;
  const txt = lider && +lider.pontos > 0
    ? `1º lugar na semana: ${lider.nome} com ${lider.pontos} pontos${+lider.pontos < min ? ` (faltam ${min - lider.pontos} para o mínimo)` : ''}.`
    : 'Nenhuma equipe pontuou ainda nesta semana.';
  aviso(`Pote de ouro: ${brl(P.cofre)} no cofre`, txt, p.perfil === 'lider' ? 'pote' : p.perfil === 'agente' ? 'eu' : 'promocoes', 'venda potav');
  somDinheiro();
}

/* ---- Chamados (T.I. e financeiro): som e aviso quando chega chamado, e alarme repetido enquanto houver
   chamado urgente que ninguém assumiu. Confere a cada 15 s, mesmo com a aba em segundo plano. ---- */
const CH = { ids: null, ultimoAlarme: 0 };
function somChamado(forte) {
  try {
    _ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const tocar = () => {
      const t0 = _ac.currentTime, seq = forte ? [[880, 0], [660, 0.22], [880, 0.44], [660, 0.66], [880, 0.88]] : [[740, 0], [988, 0.18]];
      seq.forEach(([f, d]) => {
        const o = _ac.createOscillator(), g = _ac.createGain();
        o.type = forte ? 'square' : 'sine'; o.frequency.setValueAtTime(f, t0 + d);
        g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(forte ? 0.12 : 0.18, t0 + d + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.2);
        o.connect(g).connect(_ac.destination); o.start(t0 + d); o.stop(t0 + d + 0.22);
      });
    };
    if (_ac.state === 'suspended') {
      const uma = () => { _ac.resume().then(tocar); document.removeEventListener('click', uma, true); };
      _ac.resume().then(() => (_ac.state === 'running' ? (document.removeEventListener('click', uma, true), tocar()) : null)).catch(() => {});
      document.addEventListener('click', uma, true);
    } else tocar();
  } catch { /* sem áudio */ }
}
export async function vigiarChamados(ctx, render) {
  // só quem atende chamados recebe o aviso (T.I. e financeiro); o STO não tem Chamados no menu
  const p = ctx.perfil; if (!p || !['ti', 'financeiro'].includes(p.perfil)) return;
  const { data, error } = await sb.from('chamados').select('id, titulo, categoria, nivel, prioridade, aberto_nome, status').in('status', ['aberto', 'andamento']).then((r) => r, () => ({ error: true }));
  if (error || !data) return;
  const nivel = (c) => c.nivel || (c.prioridade === 'Urgente' ? 'agente' : 'normal');
  const novos = CH.ids ? data.filter((c) => !CH.ids.has(c.id)) : [];
  const mudou = CH.ids && (novos.length || data.length !== CH.ids.size);
  CH.ids = new Set(data.map((c) => c.id));
  for (const c of novos.slice(0, 3)) aviso(nivel(c) === 'operacao' ? '🚨 Operação parada' : nivel(c) === 'agente' ? 'Agente parado' : 'Chamado novo', `#${c.id} · ${c.titulo}${c.aberto_nome ? ' · ' + c.aberto_nome : ''}`, 'chamados', nivel(c) === 'normal' ? '' : 'urg');
  // som: chamado novo; e, enquanto houver urgente sem resolver, alarme a cada 2 minutos
  const urg = data.filter((c) => nivel(c) !== 'normal' && c.status === 'aberto');   // em andamento já tem alguém cuidando: não repete o alarme
  if (novos.length) { somChamado(novos.some((c) => nivel(c) !== 'normal')); CH.ultimoAlarme = Date.now(); }
  else if (urg.length && Date.now() - CH.ultimoAlarme > 120e3) { somChamado(true); CH.ultimoAlarme = Date.now(); }
  if (mudou && ctx.rota === 'chamados' && !document.querySelector('#ov.on')) render();
  // título da aba pisca com a contagem de urgentes
  document.title = urg.length ? `(${urg.length}) Chamados urgentes · VORA STO` : document.title.replace(/^\(\d+\) Chamados urgentes · /, '');
}
