/* Pagamento dentro do Meu perfil: o demonstrativo que o setor financeiro enviou, com confirmar ou contestar. Cada pessoa vê só o próprio. */
import { sb } from '../sb.js';
import { $, esc, MES, toast, modal, closeM, fdt } from '../ui.js';

const brl = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nomeMes = (m) => `${MES[+String(m).slice(5, 7) - 1]} de ${String(m).slice(0, 4)}`;
let L = [];

export async function contarPagamentos(ctx) {
  if (!ctx.perfil || ['diretoria', 'financeiro', 'suporte'].includes(ctx.perfil.perfil)) return 0;
  const { count } = await sb.from('folha_itens').select('id', { count: 'exact', head: true }).eq('perfil_id', ctx.perfil.id).eq('status', 'enviada');
  return count || 0;
}

export async function blocoPagamento(ctx) {
  const { data, error } = await sb.from('folha_itens').select('*').eq('perfil_id', ctx.perfil.id).neq('status', 'previa').order('mes', { ascending: false }).limit(3);   // prévia não foi enviada: não aparece (o STO lê tudo)
  if (error) return '';
  L = data || [];
  const st = (i) => i.status === 'confirmada' ? ['confirmado', 'ok'] : i.status === 'contestada' ? ['contestado, aguardando o financeiro', 'co'] : ['aguardando sua resposta', 'yl'];
  const card = (i) => {
    const c = i.calculo || {}, aj = i.ajustes || [], s = st(i);
    return `<div class="card mb"><div class="row mb" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">Pagamento de ${nomeMes(i.mes)}</h2><span class="tag ${s[1]}">${s[0]}</span><span class="sp"></span>${i.status === 'enviada' ? `<span class="sm mut">responda até ${fdt(new Date(i.prazo).toLocaleString('sv').replace(' ', 'T'))}</span>` : ''}</div>
      <div class="hcal"><div><span>Salário fixo</span><b>${c.fixo != null ? brl(c.fixo) : '—'}</b></div><div><span>Comissão <small class="mut">(${esc(String(c.explica || '').replace(/^fixo [^+]*\+ /, ''))})</small></span><b>${brl(c.comissao - (c.extras || []).reduce((s, e) => s + e.valor, 0))}</b></div>${(c.extras || []).map((e) => `<div><span>${esc(e.nome)} <small class="mut">${esc(e.como)}</small></span><b>${brl(e.valor)}</b></div>`).join('')}
      ${(c.promos || []).filter((p) => p.status === 'validada').map((p) => `<div><span>${esc(p.nome)} <small class="mut">${esc(p.detalhe || '')}</small></span><b>${brl(p.valor)}</b></div>`).join('')}
      ${(c.descontos || []).map((d) => `<div><span>Ocorrência: ${esc(d.nome)} <small class="mut">${d.data.slice(8, 10)}/${d.data.slice(5, 7)}</small></span><b>− ${brl(d.valor)}</b></div>`).join('')}
      ${aj.map((a) => `<div><span>${a.tipo === 'desconto' ? 'Desconto' : 'Acréscimo'}: ${esc(a.motivo)}${a.descricao ? ` <small class="mut">${esc(a.descricao)}</small>` : ''}</span><b>${a.tipo === 'desconto' ? '− ' : '+ '}${brl(a.valor)}</b></div>`).join('')}
      <div class="tot"><span>Total a receber</span><b>${brl(i.total)}</b></div></div>
      ${(c.promos || []).some((p) => p.status !== 'validada') ? `<p class="sm mut">Em validação, fora deste total: ${(c.promos || []).filter((p) => p.status !== 'validada').map((p) => `${esc(p.nome)} (${brl(p.valor)})`).join(', ')}.</p>` : ''}
      ${i.contestacao ? `<div class="note" style="margin-top:10px"><b>Sua contestação:</b> ${esc(i.contestacao)}</div>` : ''}
      ${i.status === 'enviada' ? `<div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn p" data-pgok="${i.id}">Está correto</button><button class="btn" data-pgct="${i.id}">Contestar</button></div>` : ''}
      ${i.status === 'confirmada' && i.respondida_em ? `<p class="sm mut" style="margin-bottom:0">Você confirmou em ${fdt(new Date(i.respondida_em).toLocaleString('sv').replace(' ', 'T'))}.</p>` : ''}</div>`;
  };
  return L.map(card).join('');
}

export async function acoesPagamento(e, ctx, render) {
  if (!['head', 'eu'].includes(ctx.rota) || e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.pgok) {
    if (!confirm('Confirmar que o valor está correto?')) return;
    const { error } = await sb.rpc('responder_folha', { p_id: b.dataset.pgok, p_confirma: true }); if (error) return toast(error.message);
    toast('Confirmado. Obrigado!'); return render();
  }
  if (b.dataset.pgct) {
    const id = b.dataset.pgct;
    modal(`<h2>Contestar o valor</h2><form class="form" id="fpgc"><label class="f">O que está errado?<textarea id="pgt" rows="4" required placeholder="Ex.: faltou a promoção de rei da semana de 01/12"></textarea></label>
      <div class="err" id="pgerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar contestação</button></div></form>`);
    $('#pgt').focus();
    $('#fpgc').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const { error } = await sb.rpc('responder_folha', { p_id: id, p_confirma: false, p_texto: $('#pgt').value });
      if (error) return ($('#pgerr').textContent = error.message);
      closeM(); toast('Contestação enviada ao financeiro.'); render();
    });
  }
}
