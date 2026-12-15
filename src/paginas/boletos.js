/* Boletos e negados — carência de clientes
   O agente ou closer registra o cliente (nome, e-mail, tipo e data). A carência vale até o fim do 7º dia depois da data.
   A lista com busca é de toda a operação (e-mail dos outros aparece parcial para agentes e closers).
   Se outra pessoa ativar o cliente durante a carência, o suporte confirma e escolhe a conta, que passa para o responsável. */
import { sb } from '../sb.js';
import { $, esc, toast, modal, closeM } from '../ui.js';

const UI = { busca: '', filtro: 'carencia' };
let L = [];
const fd = (d) => (d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) : '—');
const hojeSP = () => new Date().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });
const dias = (ate) => Math.round((new Date(ate + 'T12:00') - new Date(hojeSP() + 'T12:00')) / 864e5);
const brl = (v) => (v == null ? '—' : (+v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));

export async function paginaBoletos(ctx) {
  const pf = ctx.perfil.perfil, REG = ['agente', 'closer'].includes(pf), GER = ['admin', 'suporte'].includes(pf);
  const { data, error } = await sb.rpc('boletos_lista', { p_busca: UI.busca || null });
  if (error) return `<div class="card">Não foi possível carregar: ${esc(error.message)}</div>`;
  L = data || [];
  const cont = { carencia: L.filter((x) => x.em_carencia).length, meus: L.filter((x) => x.meu).length, ativados: L.filter((x) => x.situacao === 'ativado').length, vencidos: L.filter((x) => x.situacao === 'aberto' && !x.em_carencia).length };
  const lista = L.filter((x) => UI.filtro === 'todos' || (UI.filtro === 'carencia' && x.em_carencia) || (UI.filtro === 'meus' && x.meu)
    || (UI.filtro === 'ativados' && x.situacao === 'ativado') || (UI.filtro === 'vencidos' && x.situacao === 'aberto' && !x.em_carencia));
  const st = (x) => (x.situacao === 'ativado' ? `<span class="tag ok">ativado · conta para ${esc(x.responsavel)}</span>`
    : x.em_carencia ? `<span class="tag co">em carência · ${dias(x.ate) === 0 ? 'último dia' : `faltam ${dias(x.ate)} dia${dias(x.ate) > 1 ? 's' : ''}`}</span>` : '<span class="tag ln">livre (carência vencida)</span>');
  const linha = (x) => `<div class="li bnl"><div style="flex:1;min-width:0">
      <div class="row" style="gap:8px;flex-wrap:wrap"><span class="tag ${x.tipo === 'boleto' ? 'yl' : 'ln'}">${x.tipo === 'boleto' ? 'Boleto' : 'Negado'}</span><b>${esc(x.cliente_nome)}</b><span class="sm mut">${esc(x.cliente_email)}</span></div>
      <div class="sm mut" style="margin-top:3px">Gerado em ${fd(x.gerado_em)} · carência até ${fd(x.ate)} às 23:59 · <b style="color:var(--ink)">${esc(x.responsavel)}</b>${x.equipe ? ' · ' + esc(x.equipe) : ''}${x.situacao === 'ativado' && x.ativado_por ? ` · ativado por ${esc(x.ativado_por)} em ${fd(x.conta_data)}` : ''}${x.obs ? ` · ${esc(x.obs)}` : ''}</div></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">${st(x)}
      ${GER && x.situacao === 'aberto' ? `<button class="btn s p" data-bnat="${x.id}">Cliente ativou</button>` : ''}
      ${(x.meu || GER) && x.situacao === 'aberto' ? `<button class="lgh" data-bncan="${x.id}" title="Cancelar registro">Cancelar</button>` : ''}</div></div>`;
  return `<div class="top"><div><h1>Boletos e negados</h1><div class="sub">Carência de 7 dias para quem gerou o boleto ou passou o negado. Antes de ativar um cliente, consulte aqui.</div></div>
    ${REG ? '<div class="ctrls"><button class="btn p" id="bnnovo">Registrar boleto ou negado</button></div>' : ''}</div>
    <div class="card mb"><div class="row" style="gap:8px;flex-wrap:wrap"><input id="bnbusca" placeholder="Buscar por nome ou e-mail do cliente" value="${esc(UI.busca)}" style="flex:1;min-width:220px"><button class="btn" id="bnbuscar">Buscar</button>${UI.busca ? '<button class="lgh" id="bnlimpa">Limpar</button>' : ''}</div>
      ${UI.busca ? `<div style="margin-top:10px">${L.some((x) => x.em_carencia) ? `<b style="color:var(--cot)">🔒 Em carência</b> <span class="sm mut">— não ative: a conta vai para ${esc(L.find((x) => x.em_carencia).responsavel)}.</span>` : '<b style="color:var(--ok,#2e9d6b)">✅ Livre</b> <span class="sm mut">— nenhum boleto ou negado em carência para essa busca.</span>'}</div>` : ''}</div>
    <div class="tabs mb">${(REG ? [['carencia', 'Em carência'], ['meus', 'Meus']] : [['carencia', 'Em carência'], ['vencidos', 'Vencidos'], ['ativados', 'Ativados'], ['todos', 'Todos']]).map(([k, n]) => `<button class="tab ${UI.filtro === k ? 'on' : ''}" data-bnf="${k}">${n}${cont[k] != null ? ` ${cont[k]}` : ''}</button>`).join('')}</div>
    <div class="card">${lista.length ? `<div class="list">${lista.map(linha).join('')}</div>` : '<div class="empty">Nada aqui.</div>'}</div>`;
}

function formRegistro(render) {
  const hoje = hojeSP(), min = new Date(new Date(hoje + 'T12:00') - 7 * 864e5).toISOString().slice(0, 10);
  modal(`<h2>Registrar boleto ou negado</h2><form class="form" id="fbn">
    <div class="f"><span>Tipo</span><div class="row" style="gap:16px"><label class="row" style="gap:6px"><input type="radio" name="bnt" value="boleto" checked style="width:auto">Boleto gerado</label><label class="row" style="gap:6px"><input type="radio" name="bnt" value="negado" style="width:auto">Negado</label></div></div>
    <label class="f">Nome completo do cliente<input id="bnn" required maxlength="120" autocomplete="off"></label>
    <label class="f">E-mail do cliente<input id="bne" type="email" required maxlength="160" autocomplete="off"></label>
    <label class="f">Data em que gerou<input id="bnd" type="date" value="${hoje}" min="${min}" max="${hoje}" required></label>
    <label class="f">Observação (opcional)<input id="bno" maxlength="200"></label>
    <p class="sm mut" style="margin:0">A carência vale até o fim do 7º dia depois dessa data. Se o cliente já estiver em carência com outra pessoa, o sistema avisa.</p>
    <div class="err" id="bnerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Registrar</button></div></form>`);
  $('#fbn').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.rpc('registrar_boleto', { p_tipo: document.querySelector('[name=bnt]:checked').value, p_nome: $('#bnn').value, p_email: $('#bne').value, p_data: $('#bnd').value, p_obs: $('#bno').value });
    if (error) return ($('#bnerr').textContent = error.message);
    closeM(); toast('Registrado. Carência de 7 dias contando.'); UI.filtro = 'meus'; render();
  });
}

async function formAtivou(id, render) {
  const x = L.find((y) => y.id === id); if (!x) return;
  const { data, error } = await sb.rpc('boleto_contas_possiveis', { p_id: id });
  if (error) return toast(error.message);
  modal(`<h2>Cliente ativado por outra pessoa</h2>
    <p class="sm mut" style="margin-top:0"><b>${esc(x.cliente_nome)}</b> · ${esc(x.cliente_email)} · ${x.tipo === 'boleto' ? 'boleto' : 'negado'} de ${esc(x.responsavel)} · carência de ${fd(x.gerado_em)} a ${fd(x.ate)}</p>
    <p class="sm" style="margin:0 0 8px">Escolha a conta que é deste cliente. Ela passa para <b>${esc(x.responsavel)}</b> e continua com ela nas próximas importações.</p>
    ${data?.length ? `<div class="list" style="max-height:50vh;overflow:auto">${data.map((c) => `<label class="li row" style="gap:10px;cursor:pointer"><input type="radio" name="bnc" value="${c.conta_id}" style="width:auto"><div style="flex:1"><b>${esc(c.agente || '—')}</b>${c.equipe ? ` <span class="sm mut">· ${esc(c.equipe)}</span>` : ''}<div class="sm mut">${fd(c.data)}${c.hora ? ' · ' + String(c.hora).slice(0, 5) : ''} · ${brl(c.faturamento)}${c.marca ? ' · ' + esc(c.marca) : ''}${c.potencial ? ' · ' + esc(c.potencial) : ''}</div></div></label>`).join('')}</div>`
      : '<div class="empty">Nenhuma conta de outro agente nesse período. Se a conta ainda não entrou na planilha, volte depois da próxima importação.</div>'}
    <div class="err" id="bnaerr"></div><div class="foot"><button class="btn" data-close>Cancelar</button>${data?.length ? '<button class="btn p" id="bnaok">Confirmar e passar a conta</button>' : ''}</div>`);
  $('#bnaok')?.addEventListener('click', async () => {
    const c = document.querySelector('[name=bnc]:checked')?.value; if (!c) return ($('#bnaerr').textContent = 'Escolha a conta.');
    const { error: e } = await sb.rpc('confirmar_ativacao', { p_id: id, p_conta: c });
    if (e) return ($('#bnaerr').textContent = e.message);
    closeM(); toast(`Conta passada para ${x.responsavel}.`); UI.filtro = 'ativados'; render();
  });
}

export function acoesBoletos(e, ctx, render) {
  if (ctx.rota !== 'boletos') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'bnnovo') return formRegistro(render);
  if (b.id === 'bnbuscar') { UI.busca = $('#bnbusca').value.trim(); UI.filtro = ['agente', 'closer'].includes(ctx.perfil.perfil) ? 'carencia' : 'todos'; return render(); }
  if (b.id === 'bnlimpa') { UI.busca = ''; UI.filtro = 'carencia'; return render(); }
  if (b.dataset.bnf) { UI.filtro = b.dataset.bnf; return render(); }
  if (b.dataset.bnat) return formAtivou(b.dataset.bnat, render);
  if (b.dataset.bncan) {
    if (!confirm('Cancelar este registro? O cliente fica livre.')) return;
    sb.rpc('cancelar_boleto', { p_id: b.dataset.bncan }).then(({ error }) => { if (error) return toast(error.message); toast('Registro cancelado.'); render(); });
  }
}

/* Enter na busca */
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target?.id === 'bnbusca') { e.preventDefault(); $('#bnbuscar')?.click(); } });
