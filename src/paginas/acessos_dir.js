/* Controle de acessos pela diretoria.
   - STO, suporte e heads: tela "Pedir acesso" (áreas que têm e não têm; pedido com motivo).
   - Diretoria: tela "Acessos" (pedidos, liberar ou tirar área de cada pessoa, com prazo opcional).
   O bloqueio vale no servidor (area_ok nas funções de permissão); aqui só a tela. */
import { sb, PERFIS } from '../sb.js';
import { $, esc, toast, modal, closeM } from '../ui.js';
const dt = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');

export const AREAS = {
  funcionarios: { nome: 'Funcionários', rotas: ['funcionarios'] },
  financeiro: { nome: 'Financeiro e folha', rotas: ['financeiro', 'folha', 'confirmacao'] },
  caixa: { nome: 'Caixa', rotas: ['caixa'] },
  chamados: { nome: 'Chamados (atender)', rotas: ['chamados'] },
  seguranca: { nome: 'Recuperação de conversas', rotas: ['seguranca'] },
  tiacessos: { nome: 'Acessos e contas', rotas: ['tiacessos'] },
  inventario: { nome: 'Inventário', rotas: ['inventario'] },
  pontogestao: { nome: 'Gestão do ponto', rotas: ['pontogestao'] },
  recrutamento: { nome: 'Recrutamento', rotas: ['recrutamento'] },
  promocoes: { nome: 'Promoções', rotas: ['promocoes'] },
};
export const CONTROLADOS = ['admin', 'suporte', 'lider'];
const ROTULO = { admin: 'STO', suporte: 'Suporte', lider: 'Head' };
export const areaDaRota = (r) => Object.keys(AREAS).find((k) => AREAS[k].rotas.includes(r)) || null;

// a área faz parte do padrão do perfil? (chamados: abrir chamado é de todos; "atender" é a área controlada)
function temPadrao(perfil, area) {
  if (area === 'chamados') return ['ti', 'financeiro'].includes(perfil);
  return AREAS[area].rotas.some((r) => PERFIS[perfil]?.rotas.includes(r));
}

/* rotas efetivas: padrão do perfil, menos o que a diretoria tirou, mais o que liberou */
export function rotasEfetivas(perfil, ajustes = []) {
  const base = [...(PERFIS[perfil]?.rotas || [])];
  if (!CONTROLADOS.includes(perfil)) return base;
  let rs = new Set(base);
  for (const a of ajustes) {
    const ar = AREAS[a.area]; if (!ar) continue;
    if (a.modo === 'tira') ar.rotas.forEach((r) => rs.delete(r));
    if (a.modo === 'libera') ar.rotas.forEach((r) => rs.add(r));
  }
  rs.add('pediracesso');
  return [...rs];
}
export const liberada = (ctx, area) => (ctx.ajustes || []).some((a) => a.area === area && a.modo === 'libera');

let CACHE = { id: null, em: 0, dados: [] };
export async function carregarAjustes(ctx) {
  if (!ctx.perfil || !CONTROLADOS.includes(ctx.perfil.perfil)) return (ctx.ajustes = []);
  if (CACHE.id === ctx.perfil.id && Date.now() - CACHE.em < 60000) return (ctx.ajustes = CACHE.dados);
  const { data, error } = await sb.rpc('minhas_areas');
  const d = error ? [] : (data || []).filter((a) => !a.ate || new Date(a.ate) > new Date());
  CACHE = { id: ctx.perfil.id, em: Date.now(), dados: d };
  return (ctx.ajustes = d);
}
export const esquecerAjustes = () => { CACHE = { id: null, em: 0, dados: [] }; };
const ate = (a) => (a.ate ? `até ${dt(a.ate)}` : 'sem prazo');

/* ===================== Pedir acesso (STO, suporte, heads) ===================== */
let PEDIR = { area: null };
export function pedirArea(area) { PEDIR.area = area; }
export async function paginaPedirAcesso(ctx) {
  esquecerAjustes(); const aj = await carregarAjustes(ctx);
  const { data: ped } = await sb.from('acessos_pedidos').select('*').eq('perfil_id', ctx.perfil.id).order('criado_em', { ascending: false }).limit(30);
  const P = ped || [], pf = ctx.perfil.perfil;
  const linha = (k) => {
    const a = aj.find((x) => x.area === k), tem = a ? a.modo === 'libera' : temPadrao(pf, k), pend = P.find((x) => x.area === k && x.status === 'pendente');
    const st = a ? `<span class="tag ${a.modo === 'libera' ? 'ok' : 'co'}">${a.modo === 'libera' ? 'liberada' : 'retirada'} · ${ate(a)}</span>` : tem ? '<span class="tag ok">do seu perfil</span>' : '<span class="tag">sem acesso</span>';
    return `<div class="li ${PEDIR.area === k ? 'on' : ''}"><div class="tx"><b class="sm">${esc(AREAS[k].nome)}</b></div>${st}
      ${tem ? '' : pend ? '<span class="sm mut">pedido aguardando a diretoria</span>' : `<button class="btn s p" data-pedir="${k}">Pedir acesso</button>`}</div>`;
  };
  const stp = { pendente: ['aguardando', 'yl'], liberado: ['liberado', 'ok'], recusado: ['recusado', 'co'] };
  const html = `<div class="top"><div><h1>Pedir acesso</h1><div class="sub">As áreas sensíveis são liberadas pela diretoria.</div></div></div>
    ${PEDIR.area && AREAS[PEDIR.area] && !(aj.find((x) => x.area === PEDIR.area)?.modo === 'libera' || (!aj.find((x) => x.area === PEDIR.area) && temPadrao(pf, PEDIR.area))) ? `<div class="note mb">Você não tem acesso a <b>${esc(AREAS[PEDIR.area].nome)}</b>. Peça à diretoria abaixo.</div>` : ''}
    <div class="card mb"><h2>Áreas controladas pela diretoria</h2><div class="list">${Object.keys(AREAS).map(linha).join('')}</div></div>
    ${P.length ? `<div class="card"><h2>Meus pedidos</h2><div class="list">${P.map((x) => `<div class="li"><div class="tx"><b class="sm">${esc(AREAS[x.area]?.nome || x.area)}</b><div class="sm mut">${dt(x.criado_em)} · ${esc(x.motivo)}${x.resposta ? ' · resposta: ' + esc(x.resposta) : ''}</div></div><span class="tag ${stp[x.status][1]}">${stp[x.status][0]}</span></div>`).join('')}</div></div>` : ''}`;
  PEDIR.area = null;
  return html;
}
function formPedir(area, render) {
  modal(`<h2>Pedir acesso · ${esc(AREAS[area].nome)}</h2><p class="sm mut" style="margin-top:0">A diretoria recebe o pedido e decide se libera e por quanto tempo.</p>
    <form class="form" id="fpace"><label class="f">Para que você precisa?<textarea id="pacem" maxlength="300" rows="3" required></textarea></label>
    <div class="err" id="paceerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar pedido</button></div></form>`);
  $('#fpace').onsubmit = async (ev) => {
    ev.preventDefault(); const b = ev.submitter; if (b) b.disabled = true;
    const { error } = await sb.rpc('pedir_acesso', { p_area: area, p_motivo: $('#pacem').value.trim() });
    if (error) { if (b) b.disabled = false; return ($('#paceerr').textContent = error.message); }
    closeM(); toast('Pedido enviado para a diretoria.'); render();
  };
}

/* ===================== Acessos (diretoria) ===================== */
let DIR = null;
export async function paginaAcessosDir() {
  const [pe, aj, pd, lg] = await Promise.all([
    sb.from('perfis').select('id, nome, avatar, perfil, ativo').in('perfil', CONTROLADOS).eq('ativo', true).order('nome'),
    sb.from('acessos_area').select('*'),
    sb.from('acessos_pedidos').select('*').order('criado_em', { ascending: false }).limit(100),
    sb.from('acessos_log').select('*').order('em', { ascending: false }).limit(40)]);
  const er = [pe, aj, pd].find((r) => r.error)?.error; if (er) return `<div class="card">Não foi possível carregar os acessos: ${esc(er.message)}</div>`;
  const agora = new Date();
  DIR = { P: pe.data || [], A: (aj.data || []).filter((a) => !a.ate || new Date(a.ate) > agora), D: pd.data || [], L: lg.data || [] };
  const nome = (id) => { const p = DIR.P.find((x) => x.id === id); return p ? esc(p.avatar?.trim() || p.nome) : '—'; };
  const ordem = { admin: 0, suporte: 1, lider: 2 };
  const pessoas = [...DIR.P].sort((a, b) => ordem[a.perfil] - ordem[b.perfil] || (a.avatar || a.nome).localeCompare(b.avatar || b.nome));
  const pend = DIR.D.filter((x) => x.status === 'pendente');
  const chip = (p, k) => {
    const a = DIR.A.find((x) => x.perfil_id === p.id && x.area === k), pad = temPadrao(p.perfil, k), tem = a ? a.modo === 'libera' : pad;
    const tt = a ? `${a.modo === 'libera' ? 'Liberada' : 'Retirada'} pela diretoria · ${ate(a)}` : pad ? 'Do perfil' : 'Sem acesso';
    return `<button class="acchip ${tem ? 'on' : ''} ${a ? 'aj' : ''}" data-acarea="${p.id}|${k}" title="${esc(tt)}">${esc(AREAS[k].nome)}${a?.ate ? ' ⏱' : ''}</button>`;
  };
  const acao = { libera: 'liberou', tira: 'tirou', padrao: 'voltou ao padrão', recusado: 'recusou o pedido', expirou: 'prazo encerrado' };
  return `<div class="top"><div><h1>Acessos</h1><div class="sub">Áreas sensíveis do STO, do suporte e dos heads. Só a diretoria altera.</div></div></div>
    <div class="card mb"><h2>Pedidos${pend.length ? ` (${pend.length})` : ''}</h2>${pend.length ? `<div class="list">${pend.map((x) => {
      const p = DIR.P.find((y) => y.id === x.perfil_id);
      return `<div class="li"><span class="dot"></span><div class="tx"><b class="sm">${nome(x.perfil_id)} · ${ROTULO[p?.perfil] || ''} · ${esc(AREAS[x.area]?.nome || x.area)}</b><div class="sm mut">${dt(x.criado_em)} · ${esc(x.motivo)}</div></div>
        <button class="btn s p" data-aclib="${x.id}">Liberar</button><button class="btn s" data-acrec="${x.id}">Recusar</button></div>`; }).join('')}</div>` : '<div class="empty">Nenhum pedido aguardando.</div>'}</div>
    <div class="card mb"><h2>Quem tem acesso a quê</h2><p class="sm mut" style="margin-top:0">Verde: tem acesso. Clique numa área para liberar, tirar ou voltar ao padrão do perfil, com prazo se quiser. ⏱ = com prazo.</p>
      <div class="list">${pessoas.map((p) => `<div class="li" style="align-items:flex-start"><div class="tx" style="min-width:150px;flex:0 0 170px"><b class="sm">${esc(p.avatar?.trim() || p.nome)}</b><div class="sm mut">${ROTULO[p.perfil]}</div></div>
        <div class="acchips">${Object.keys(AREAS).map((k) => chip(p, k)).join('')}</div></div>`).join('')}</div></div>
    ${DIR.L.length ? `<div class="card"><h2>Histórico</h2><div class="list">${DIR.L.map((l) => `<div class="li"><div class="tx"><span class="sm">${dt(l.em)} · ${nome(l.perfil_id)} · ${esc(AREAS[l.area]?.nome || l.area)} · ${acao[l.acao] || esc(l.acao)}${l.ate ? ' até ' + dt(l.ate) : ''}</span></div></div>`).join('')}</div></div>` : ''}`;
}

function formArea(pid, area, render, pedido = null) {
  const p = DIR.P.find((x) => x.id === pid), a = DIR.A.find((x) => x.perfil_id === pid && x.area === area), pad = temPadrao(p.perfil, area);
  const atual = a ? a.modo : 'padrao';
  modal(`<h2>${esc(AREAS[area].nome)} · ${esc(p.avatar?.trim() || p.nome)}</h2>
    <p class="sm mut" style="margin-top:0">Padrão do perfil ${ROTULO[p.perfil]}: <b>${pad ? 'tem acesso' : 'sem acesso'}</b>.${a ? ` Hoje: ${a.modo === 'libera' ? 'liberada' : 'retirada'} pela diretoria (${ate(a)}).` : ''}</p>
    <form class="form" id="facar">
      <div class="segm" id="acmodo">${[['libera', 'Liberar'], ['tira', 'Tirar'], ['padrao', 'Padrão do perfil']].map(([k, n]) => `<button type="button" data-acm="${k}" class="${(pedido ? 'libera' : atual) === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <label class="f" id="acprz">Prazo<select id="acate"><option value="">Sem prazo (até a diretoria mudar)</option><option value="2">2 horas</option><option value="24">24 horas</option><option value="168">7 dias</option><option value="720">30 dias</option><option value="d">Até uma data…</option></select></label>
      <label class="f" id="acdtl" hidden>Até<input type="datetime-local" id="acdt"></label>
      <div class="err" id="acerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  let modo = pedido ? 'libera' : atual;
  const prz = () => { $('#acprz').hidden = modo === 'padrao'; $('#acdtl').hidden = modo === 'padrao' || $('#acate').value !== 'd'; };
  document.querySelectorAll('[data-acm]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.acm; document.querySelectorAll('[data-acm]').forEach((x) => x.classList.toggle('on', x === b)); prz(); }));
  $('#acate').addEventListener('change', prz); prz();
  $('#facar').onsubmit = async (ev) => {
    ev.preventDefault();
    let fim = null; const v = $('#acate').value;
    if (modo !== 'padrao' && v === 'd') { if (!$('#acdt').value) return ($('#acerr').textContent = 'Escolha a data.'); fim = new Date($('#acdt').value).toISOString(); }
    else if (modo !== 'padrao' && v) fim = new Date(Date.now() + +v * 3600e3).toISOString();
    const b = ev.submitter; if (b) b.disabled = true;
    const { error } = await sb.rpc('acesso_definir', { p_perfil: pid, p_area: area, p_modo: modo === 'padrao' ? null : modo, p_ate: fim, p_pedido: pedido });
    if (error) { if (b) b.disabled = false; return ($('#acerr').textContent = error.message); }
    closeM(); toast(modo === 'libera' ? 'Acesso liberado.' : modo === 'tira' ? 'Acesso retirado.' : 'Voltou ao padrão do perfil.'); render();
  };
}
function formRecusar(id, render) {
  modal(`<h2>Recusar pedido</h2><form class="form" id="facrec"><label class="f">Resposta (opcional)<input id="acrecm" maxlength="200"></label>
    <div class="err" id="acrecerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Recusar</button></div></form>`);
  $('#facrec').onsubmit = async (ev) => {
    ev.preventDefault();
    const { error } = await sb.rpc('acesso_recusar', { p_pedido: id, p_resposta: $('#acrecm').value.trim() || null });
    if (error) return ($('#acrecerr').textContent = error.message);
    closeM(); toast('Pedido recusado.'); render();
  };
}

export function acoesAcessosDir(e, ctx, render) {
  if (e.type !== 'click') return;
  if (ctx.rota === 'pediracesso') { const b = e.target.closest('[data-pedir]'); if (b) formPedir(b.dataset.pedir, render); return; }
  if (ctx.rota !== 'acessosdir' || ctx.perfil?.perfil !== 'diretoria' || !DIR) return;
  const c = e.target.closest('[data-acarea]'); if (c) { const [pid, area] = c.dataset.acarea.split('|'); return formArea(pid, area, render); }
  const l = e.target.closest('[data-aclib]'); if (l) { const x = DIR.D.find((y) => y.id === +l.dataset.aclib); if (x && AREAS[x.area]) formArea(x.perfil_id, x.area, render, x.id); return; }
  const r = e.target.closest('[data-acrec]'); if (r) formRecusar(+r.dataset.acrec, render);
}
