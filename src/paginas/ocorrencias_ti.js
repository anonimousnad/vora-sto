/* Ocorrências do T.I.: advertência ou multa por equipamento (mau uso, quebra, perda…) para agentes e closers.
   O T.I. vê só o que o T.I. lançou. A multa vai para a folha: de uma vez ou em parcelas mensais. */
import { sb } from '../sb.js';
import { $, esc, today, toast, modal, closeM, fdy } from '../ui.js';

const MOTIVOS = ['Mau uso do equipamento', 'Quebra do equipamento', 'Dano ao equipamento', 'Perda do equipamento', 'Outro'];
const PROV = ['Advertência verbal', 'Advertência escrita', 'Multa'];
const brl = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (s) => { const t = String(s ?? '').trim(); if (!t) return null; return +t.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); };
let D = { oc: [], pes: [], itens: [] };

export async function paginaOcorrenciasTi() {
  const [o, p, i] = await Promise.all([
    sb.from('ocorrencias').select('*').eq('origem', 'ti').order('data_auditoria', { ascending: false }),
    sb.rpc('ti_pessoas'),
    sb.from('inv_itens').select('codigo, descricao').order('codigo'),
  ]);
  if (o.error) return `<div class="card">Não foi possível carregar: ${esc(o.error.message)}</div>`;
  D = { oc: o.data || [], pes: p.data || [], itens: i.data || [] };
  const P = (id) => D.pes.find((x) => x.id === id);
  return `<div class="top"><div><h1>Ocorrências</h1><div class="sub">Advertências e multas por equipamento (mau uso, quebra, perda). A multa vai para a folha, de uma vez ou parcelada.</div></div>
    <div class="ctrls"><button class="btn p" id="otnova">Nova ocorrência</button></div></div>
    <div class="card">${D.oc.length ? `<div class="list">${D.oc.map((x) => `<div class="li"><span class="dot ${+x.desconto ? '' : 'g'}"></span><div class="tx">
      <b class="sm">${esc(P(x.agente_id)?.nome || 'Agente')} · ${esc(x.motivo || 'Ocorrência')}</b>
      <div class="sm mut">${fdy(x.data_auditoria)} · ${esc(x.providencia || '')}${+x.desconto ? ` · ${brl(x.desconto)}${x.parcelas > 1 ? ` em ${x.parcelas}x de ${brl(x.desconto / x.parcelas)}` : ' de uma vez'}` : ''}</div>
      ${x.descricao ? `<div class="sm">${esc(x.descricao)}</div>` : ''}</div><button class="lgh" data-oted="${x.id}">editar</button></div>`).join('')}</div>` : '<div class="empty">Nenhuma ocorrência lançada pelo T.I.</div>'}</div>`;
}

function form(render, x) {
  const outro = x?.motivo && !MOTIVOS.includes(x.motivo);
  modal(`<h2>${x ? 'Editar ocorrência' : 'Nova ocorrência do T.I.'}</h2><form class="form" id="fot">
    <div class="fr"><label class="f">Agente ou closer<select id="otp" required><option value="">Escolher</option>${D.pes.map((p) => `<option value="${p.id}" ${x?.agente_id === p.id ? 'selected' : ''}>${esc(p.nome)}${p.papel === 'closer' ? ' (closer)' : ''}${p.equipe ? ' · ' + esc(p.equipe) : ''}</option>`).join('')}</select></label>
    <label class="f">Data do ocorrido<input type="date" id="otd" required value="${x?.data_auditoria || today()}" max="${today()}"></label></div>
    <div class="fr"><label class="f">Motivo<select id="otm" required>${MOTIVOS.map((m) => `<option ${x?.motivo === m || (m === 'Outro' && outro) ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    <label class="f" id="otow">Qual motivo<input id="oto" maxlength="80" value="${outro ? esc(x.motivo) : ''}"></label></div>
    <label class="f">Equipamento (opcional)<select id="oti"><option value="">—</option>${D.itens.map((i) => `<option value="${esc(i.codigo)}">${esc(i.codigo)} · ${esc(i.descricao)}</option>`).join('')}</select></label>
    <label class="f">O que aconteceu<textarea id="otx" rows="3" maxlength="800">${esc(x?.descricao || '')}</textarea></label>
    <label class="f">Providência<select id="otv" required>${PROV.map((p) => `<option ${x?.providencia === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
    <div class="fr" id="otmw"><label class="f">Valor da multa (R$)<input id="otval" inputmode="decimal" value="${x?.desconto != null ? String(x.desconto).replace('.', ',') : ''}" placeholder="0,00"></label>
    <label class="f">Desconto<select id="otpar">${[...Array(12)].map((_, i) => `<option value="${i + 1}" ${(x?.parcelas || 1) === i + 1 ? 'selected' : ''}>${i === 0 ? 'De uma vez' : `Em ${i + 1} parcelas mensais`}</option>`).join('')}</select></label></div>
    <p class="sm mut" id="otres"></p>
    <div class="err" id="oterr"></div><div class="foot">${x ? '<button type="button" class="btn" id="otdel">Excluir</button><span class="sp"></span>' : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`, true);
  const aj = () => {
    $('#otow').style.display = $('#otm').value === 'Outro' ? '' : 'none';
    const multa = $('#otv').value === 'Multa'; $('#otmw').style.display = multa ? '' : 'none';
    const v = num($('#otval').value), n = +$('#otpar').value;
    $('#otres').textContent = multa && v > 0 ? (n > 1 ? `Desconto de ${brl(v / n)} por mês na folha, por ${n} meses a partir do mês da ocorrência.` : `Desconto de ${brl(v)} na folha do mês da ocorrência.`) : '';
  };
  ['#otm', '#otv', '#otpar'].forEach((s) => $(s).addEventListener('change', aj)); $('#otval').addEventListener('input', aj); aj();
  $('#otdel')?.addEventListener('click', async () => { if (!confirm('Excluir esta ocorrência?')) return; const { error } = await sb.from('ocorrencias').delete().eq('id', x.id); if (error) return ($('#oterr').textContent = error.message); closeM(); toast('Ocorrência excluída.'); render(); });
  $('#fot').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const multa = $('#otv').value === 'Multa', v = num($('#otval').value);
    if (multa && !(v > 0)) return ($('#oterr').textContent = 'Informe o valor da multa.');
    const mot = $('#otm').value === 'Outro' ? ($('#oto').value.trim() || 'Outro') : $('#otm').value;
    const eqp = $('#oti').value, txt = $('#otx').value.trim();
    const dados = { agente_id: $('#otp').value, data_auditoria: $('#otd').value, motivo: mot, providencia: $('#otv').value, tipo: 'administrativa', origem: 'ti',
      descricao: [eqp && !txt.includes(eqp) ? `Equipamento ${eqp}.` : '', txt].filter(Boolean).join(' ') || null,
      desconto: multa ? Math.round(v * 100) / 100 : null, parcelas: multa ? +$('#otpar').value : 1, aplicacao_responsavel: 'ti' };
    const r = x ? await sb.from('ocorrencias').update(dados).eq('id', x.id) : await sb.from('ocorrencias').insert({ ...dados, criado_por: (await sb.auth.getUser()).data.user?.id, aplicada_em: new Date().toISOString() });
    if (r.error) return ($('#oterr').textContent = r.error.message);
    closeM(); toast('Ocorrência salva.'); render();
  });
}

export function acoesOcorrenciasTi(e, ctx, render) {
  if (ctx.rota !== 'ocorti' || e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'otnova') return form(render);
  if (b.dataset.oted) return form(render, D.oc.find((x) => x.id === b.dataset.oted));
}
