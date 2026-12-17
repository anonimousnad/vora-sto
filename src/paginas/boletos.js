/* Boletos e negados — carência de clientes
   O agente ou closer registra o cliente (nome, e-mail, tipo e data). A carência vale até o fim do 7º dia depois da data.
   Agentes e closers veem só o que está em carência (e-mail dos outros parcial); vencidos e ativados ficam para suporte e gestão.
   "Ativo": o próprio agente marca os seus (só tira da lista); se ele não souber, o suporte marca com o Cód da conta.
   O dono da conta continua sendo o da planilha (o suporte troca lá, se precisar). */
import { sb } from '../sb.js';
import { $, esc, toast, modal, closeM } from '../ui.js';

const UI = { busca: '', filtro: 'carencia' };
const ANDAMENTOS = ['Pendente', 'Aguardando pagamento', 'Aguardando nova tentativa', 'Em negociação', 'Sem retorno do cliente', 'Desistiu'];
let L = [];
const fd = (d) => (d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) : '—');
const hojeSP = () => new Date().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });
const dias = (ate) => Math.round((new Date(ate + 'T12:00') - new Date(hojeSP() + 'T12:00')) / 864e5);

export async function paginaBoletos(ctx) {
  const pf = ctx.perfil.perfil, REG = ['agente', 'closer'].includes(pf), GER = ['admin', 'suporte'].includes(pf);
  const { data, error } = await sb.rpc('boletos_lista', { p_busca: UI.busca || null });
  if (error) return `<div class="card">Não foi possível carregar: ${esc(error.message)}</div>`;
  L = data || [];
  // cliente ativo sai da lista: só aparece na aba Ativados (histórico da gestão)
  const ab = (x) => x.situacao === 'aberto';
  const cont = { carencia: L.filter((x) => ab(x) && x.em_carencia).length, meus: L.filter((x) => ab(x) && x.meu).length, ativados: L.filter((x) => x.situacao === 'ativado').length, vencidos: L.filter((x) => ab(x) && !x.em_carencia).length, todos: L.filter(ab).length };
  const lista = L.filter((x) => (ab(x) && (UI.filtro === 'todos' || (UI.filtro === 'carencia' && x.em_carencia) || (UI.filtro === 'meus' && x.meu)))
    || (UI.filtro === 'ativados' && x.situacao === 'ativado') || (UI.filtro === 'vencidos' && ab(x) && !x.em_carencia));
  const st = (x) => (x.situacao === 'ativado' ? `<span class="tag ok">ativo${x.conta_codigo ? ` · Cód ${esc(x.conta_codigo)}` : ' · marcado pelo agente'}</span>`
    : x.em_carencia ? `<span class="tag co">em carência · ${dias(x.ate) === 0 ? 'último dia' : `faltam ${dias(x.ate)} dia${dias(x.ate) > 1 ? 's' : ''}`}</span>` : '<span class="tag ln">livre (carência vencida)</span>');
  const linha = (x) => `<div class="li bnl"><div style="flex:1;min-width:0">
      <div class="row" style="gap:8px;flex-wrap:wrap"><span class="tag ${x.tipo === 'boleto' ? 'yl' : 'ln'}">${x.tipo === 'boleto' ? 'Boleto' : 'Negado'}</span><b>${esc(x.cliente_nome)}</b><span class="sm mut">${esc(x.cliente_email)}</span>
        ${x.situacao === 'aberto' && (x.meu || GER) ? `<select class="bnand" data-bnand="${x.id}" aria-label="Status" style="width:auto;padding:2px 8px;font-size:12px">${[...new Set([...ANDAMENTOS, x.andamento || 'Pendente'])].map((a) => `<option ${a === (x.andamento || 'Pendente') ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>` : ab(x) ? `<span class="tag">${esc(x.andamento || 'Pendente')}</span>` : ''}</div>
      <div class="sm mut" style="margin-top:3px">Gerado em ${fd(x.gerado_em)} · carência até ${fd(x.ate)} às 23:59 · <b style="color:var(--ink)">${esc(x.responsavel)}</b>${x.equipe ? ' · ' + esc(x.equipe) : ''}${x.situacao === 'ativado' && x.conta_agente ? ` · conta de ${esc(x.conta_agente)} em ${fd(x.conta_data)}` : ''}${x.obs ? ` · ${esc(x.obs)}` : ''}</div></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">${st(x)}
      ${(GER || x.meu) && x.situacao === 'aberto' ? `<button class="btn s p" data-bnat="${x.id}">Marcar ativo</button>` : ''}
      ${ab(x) && x.meu ? `<button class="btn s" data-bned="${x.id}">Editar</button>` : ''}${ab(x) && (x.meu || GER) ? `<button class="lgh" data-bncan="${x.id}" title="Excluir registro">Excluir</button>` : ''}</div></div>`;
  return `<div class="top"><div><h1>Boletos e negados</h1><div class="sub">Carência de 7 dias para quem gerou o boleto ou passou o negado. Antes de ativar um cliente, consulte aqui.</div></div>
    ${REG ? '<div class="ctrls"><button class="btn p" id="bnnovo">Registrar boleto ou negado</button></div>' : ''}</div>
    <div class="card mb"><div class="row" style="gap:8px;flex-wrap:wrap"><input id="bnbusca" placeholder="Buscar por nome ou e-mail do cliente" value="${esc(UI.busca)}" style="flex:1;min-width:220px"><button class="btn" id="bnbuscar">Buscar</button>${UI.busca ? '<button class="lgh" id="bnlimpa">Limpar</button>' : ''}</div>
      ${UI.busca ? `<div style="margin-top:10px">${L.some((x) => x.em_carencia) ? `<b style="color:var(--cot)">🔒 Em carência</b> <span class="sm mut">— não ative: o cliente está com ${esc(L.find((x) => x.em_carencia).responsavel)}.</span>` : '<b style="color:var(--ok,#2e9d6b)">✅ Livre</b> <span class="sm mut">— nenhum boleto ou negado em carência para essa busca.</span>'}</div>` : ''}</div>
    <div class="tabs mb">${(REG ? [['carencia', 'Em carência'], ['meus', 'Meus']] : [['carencia', 'Em carência'], ['vencidos', 'Vencidos'], ['ativados', 'Ativados'], ['todos', 'Todos']]).map(([k, n]) => `<button class="tab ${UI.filtro === k ? 'on' : ''}" data-bnf="${k}">${n}${cont[k] != null ? ` ${cont[k]}` : ''}</button>`).join('')}</div>
    ${UI.filtro === 'ativados' ? '<p class="sm mut" style="margin:-6px 0 10px">O cliente ativo fica aqui por 5 dias e depois é apagado do sistema.</p>' : ''}<div class="card">${lista.length ? `<div class="list">${lista.map(linha).join('')}</div>` : '<div class="empty">Nada aqui.</div>'}</div>`;
}

function formRegistro(render, x = null) {
  const hoje = hojeSP(), min = new Date(new Date(hoje + 'T12:00') - 7 * 864e5).toISOString().slice(0, 10);
  const tp = x?.tipo || 'boleto';
  modal(`<h2>${x ? 'Editar' : 'Registrar'} boleto ou negado</h2><form class="form" id="fbn">
    <div class="f"><span>Tipo</span><div class="row" style="gap:16px"><label class="row" style="gap:6px"><input type="radio" name="bnt" value="boleto" ${tp === 'boleto' ? 'checked' : ''} style="width:auto">Boleto gerado</label><label class="row" style="gap:6px"><input type="radio" name="bnt" value="negado" ${tp === 'negado' ? 'checked' : ''} style="width:auto">Negado</label></div></div>
    <label class="f">Nome completo do cliente<input id="bnn" required maxlength="120" autocomplete="off" value="${esc(x?.cliente_nome || '')}"></label>
    <label class="f">E-mail do cliente<input id="bne" type="email" required maxlength="160" autocomplete="off" value="${esc(x?.cliente_email || '')}"></label>
    <label class="f">Status<select id="bns">${ANDAMENTOS.map((a) => `<option ${a === (x?.andamento || 'Pendente') ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
    <label class="f">Data em que gerou<input id="bnd" type="date" value="${x?.gerado_em || hoje}" ${x && !x.meu ? '' : `min="${min}"`} max="${hoje}" required></label>
    <label class="f">Observação (opcional)<input id="bno" maxlength="200" value="${esc(x?.obs || '')}"></label>
    <p class="sm mut" style="margin:0">A carência vale até o fim do 7º dia depois dessa data. Se o cliente já estiver em carência com outra pessoa, o sistema avisa.</p>
    <div class="err" id="bnerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${x ? 'Salvar' : 'Registrar'}</button></div></form>`);
  $('#fbn').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const dados = { p_tipo: document.querySelector('[name=bnt]:checked').value, p_nome: $('#bnn').value, p_email: $('#bne').value, p_data: $('#bnd').value, p_obs: $('#bno').value };
    const { error } = x ? await sb.rpc('editar_boleto', { p_id: x.id, ...dados }).then(async (r) => (r.error || $('#bns').value === (x.andamento || 'Pendente') ? r : sb.rpc('status_boleto', { p_id: x.id, p_andamento: $('#bns').value })))
      : await sb.rpc('registrar_boleto', { ...dados, p_andamento: $('#bns').value });
    if (error) return ($('#bnerr').textContent = error.message);
    closeM(); toast(x ? 'Registro atualizado.' : 'Registrado. Carência de 7 dias contando.'); if (!x) UI.filtro = 'meus'; render();
  });
}

async function formAtivou(id, ctx, render) {
  const x = L.find((y) => y.id === id); if (!x) return;
  if (x.meu && !['admin', 'suporte'].includes(ctx.perfil.perfil)) {
    if (!confirm(`Marcar ${x.cliente_nome} como ativo? Ele sai da lista de boletos e negados.`)) return;
    const { error } = await sb.rpc('marcar_boleto_ativo', { p_id: id, p_codigo: null });
    if (error) return toast(error.message);
    toast('Marcado como ativo.'); return render();
  }
  modal(`<h2>Marcar como ativo</h2>
    <p class="sm mut" style="margin-top:0"><b>${esc(x.cliente_nome)}</b> · ${esc(x.cliente_email)} · ${x.tipo === 'boleto' ? 'boleto' : 'negado'} de ${esc(x.responsavel)} · carência de ${fd(x.gerado_em)} a ${fd(x.ate)}</p>
    <form class="form" id="fbna"><label class="f">Cód da conta (coluna "Cód" da planilha)<input id="bnac" required maxlength="20" placeholder="Ex.: V2612-0153" autocomplete="off" style="text-transform:uppercase"></label>
    <div class="err" id="bnaerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Marcar ativo</button></div></form>`);
  $('#fbna').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { data, error } = await sb.rpc('marcar_boleto_ativo', { p_id: id, p_codigo: $('#bnac').value });
    if (error) return ($('#bnaerr').textContent = error.message);
    if (data && data.mesmo_agente === false) {
      modal(`<h2>Marcado como ativo</h2><p>Na planilha, a conta <b>${esc($('#bnac')?.value?.toUpperCase() || '')}</b> está com <b>${esc(data.conta_agente || '—')}</b>${data.conta_data ? ` (${fd(data.conta_data)})` : ''}.</p>
        <p>${data.na_carencia ? `O cliente estava na carência de <b>${esc(data.responsavel)}</b>: troque o agente dessa conta na planilha para ${esc(data.responsavel)}.` : `A conta é de fora do período de carência (${fd(x.gerado_em)} a ${fd(x.ate)}), então fica com quem ativou.`}</p>
        <div class="foot"><button class="btn p" data-close>Entendi</button></div>`);
    } else { closeM(); toast('Marcado como ativo.'); }
    render();
  });
}

export function acoesBoletos(e, ctx, render) {
  if (ctx.rota !== 'boletos') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'bnnovo') return formRegistro(render);
  if (b.id === 'bnbuscar') { UI.busca = $('#bnbusca').value.trim(); UI.filtro = ['agente', 'closer'].includes(ctx.perfil.perfil) ? 'carencia' : 'todos'; return render(); }
  if (b.id === 'bnlimpa') { UI.busca = ''; UI.filtro = 'carencia'; return render(); }
  if (b.dataset.bnf) { UI.filtro = b.dataset.bnf; return render(); }
  if (b.dataset.bnat) return formAtivou(b.dataset.bnat, ctx, render);
  if (b.dataset.bned) return formRegistro(render, L.find((y) => y.id === b.dataset.bned));
  if (b.dataset.bncan) {
    if (!confirm('Excluir este registro? O cliente sai da lista e fica livre.')) return;
    sb.rpc('excluir_boleto', { p_id: b.dataset.bncan }).then(({ error }) => { if (error) return toast(error.message); toast('Registro excluído.'); render(); });
  }
}

/* troca rápida do status na própria lista */
document.addEventListener('change', (e) => {
  const sel = e.target.closest?.('[data-bnand]'); if (!sel) return;
  sb.rpc('status_boleto', { p_id: sel.dataset.bnand, p_andamento: sel.value }).then(({ error }) => {
    if (error) return toast(error.message);
    const x = L.find((y) => y.id === sel.dataset.bnand); if (x) x.andamento = sel.value; toast('Status atualizado.');
  });
});

/* Enter na busca */
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target?.id === 'bnbusca') { e.preventDefault(); $('#bnbuscar')?.click(); } });
