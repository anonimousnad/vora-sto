/* Folha do mês (setor financeiro e administração): prévia com o cálculo de cada pessoa, ajustes (descontos e acréscimos
   por motivo), disparo da confirmação e acompanhamento das respostas (confirmou, contestou, sem resposta).
   O que vai para cada pessoa é uma foto do cálculo no momento do disparo. */
import { sb } from '../sb.js';
import { $, esc, MES, today, toast, modal, closeM, fdt, lembrar } from '../ui.js';
import { calcularMes } from '../calculo.js';

const UI = lembrar('folha', { mes: null }, ['mes']);
const brl = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const MOTIVOS = { desconto: ['Multa', 'Falta', 'Adiantamento', 'Outro'], acrescimo: ['Valor faltante', 'Bônus', 'Outro'] };
const ORDEM = { STO: 0, Head: 1, Closer: 2, Agente: 3 };
let F = null, ITENS = [];

const somaAj = (aj) => (aj || []).reduce((s, a) => s + (a.tipo === 'desconto' ? -a.valor : a.valor), 0);
const totalDe = (calc, aj) => Math.round(((calc.total || 0) + somaAj(aj)) * 100) / 100;
const situacao = (i) => i.status === 'previa' ? (i.perfil_id ? ['prévia', 'ln'] : ['sem conta no sistema', 'ln'])
  : i.status === 'confirmada' ? ['confirmou', 'ok'] : i.status === 'contestada' ? ['contestou', 'co']
  : new Date(i.prazo) < new Date() ? ['sem resposta', 'yl'] : ['aguardando', 'ln'];

function fotoDe(x) {
  return { fixo: x.fixo, comissao: Math.round((x.comissao || 0) * 100) / 100, explica: x.explica, contas: x.contas, faturamento: Math.round(x.fat * 100) / 100,
    promos: x.promos.map((p) => ({ nome: p.nome, valor: p.valor, status: p.status, detalhe: p.detalhe })), promoValidada: x.promoValidada, promoParcial: x.promoParcial, descontos: x.descontos || [], extras: x.extras || [],
    total: Math.round(x.total * 100) / 100, regraOk: x.regraOk };
}

export async function paginaFolha() {
  const hoje = today();
  if (!UI.mes) { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 2, 1); UI.mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
  const meses = [...Array(7)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const [fm, fi] = await Promise.all([sb.from('folha_meses').select('*').eq('mes', `${UI.mes}-01`).maybeSingle(), sb.from('folha_itens').select('*').eq('mes', `${UI.mes}-01`)]);
  F = fm.data; ITENS = (fi.data || []).sort((a, b) => (ORDEM[a.papel] ?? 9) - (ORDEM[b.papel] ?? 9) || (a.equipe || '').localeCompare(b.equipe || '') || a.nome.localeCompare(b.nome));
  const top = `<div class="top"><div><h1>Folha</h1><div class="sub">Prévia, ajustes e confirmação do salário de cada pessoa.</div></div>
    <div class="ctrls"><select id="fomes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>`;
  if (!F) return `${top}<div class="card"><div class="empty" style="padding:30px 0">A folha de ${nomeMes(UI.mes)} ainda não foi preparada.<br><br><button class="btn p" id="foprep">Preparar a folha</button></div><p class="sm mut">O sistema monta a prévia com o cálculo de cada pessoa (fixo, comissão e promoções validadas). Depois você ajusta e dispara a confirmação.</p></div>`;

  const previa = F.status === 'aberta', n = (f) => ITENS.filter(f).length;
  const tot = ITENS.reduce((s, i) => s + +i.total, 0);
  const kpi = (l, v, nn, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${nn ? `<div class="n">${nn}</div>` : ''}</div>`;
  const resumo = previa
    ? `${kpi('Pessoas', ITENS.length, `${n((i) => !i.perfil_id)} sem conta no sistema`)}${kpi('Ajustes', n((i) => (i.ajustes || []).length), 'pessoas com desconto ou acréscimo')}${kpi('Em validação', brl(ITENS.reduce((s, i) => s + (i.calculo.promoParcial || 0), 0)), 'promoções fora do total')}${kpi('Total da folha', brl(tot), nomeMes(UI.mes), 'hl')}`
    : `${kpi('Confirmaram', n((i) => i.status === 'confirmada'))}${kpi('Contestaram', n((i) => i.status === 'contestada'))}${kpi('Aguardando', n((i) => i.status === 'enviada'), `${n((i) => i.status === 'enviada' && new Date(i.prazo) < new Date())} sem resposta no prazo`)}${kpi('Total da folha', brl(tot), F.status === 'fechada' ? 'fechada' : 'disparada em ' + fdt(new Date(F.disparada_em).toLocaleString('sv').replace(' ', 'T')), 'hl')}`;
  const linhas = ITENS.map((i) => { const s = situacao(i), aj = somaAj(i.ajustes);
    return `<button class="folr" data-foit="${i.id}"><span class="fot"><b>${esc(i.nome)}</b><small>${i.papel}${i.equipe ? ' · ' + esc(i.equipe) : ''}</small></span>
      <span class="fon">${brl(i.calculo.total)}</span><span class="fon ${aj < 0 ? 'neg' : aj > 0 ? 'pos' : ''}">${aj ? (aj > 0 ? '+ ' : '− ') + brl(Math.abs(aj)) : '—'}</span><span class="fon"><b>${brl(i.total)}</b></span><span class="fos"><span class="tag ${s[1]}">${s[0]}</span></span></button>`; }).join('');
  const acoes = previa ? `<button class="btn s" id="forecalc">Atualizar a prévia</button><button class="btn p" id="fodisp">Disparar confirmação</button>` : '';
  return `${top}<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">${resumo}</div>
    <div class="card"><div class="row mb" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">${previa ? 'Prévia' : 'Respostas'}</h2><span class="sp"></span>${acoes}</div>
    <div class="folh"><span>Pessoa</span><span>Cálculo</span><span>Ajustes</span><span>Total</span><span>Situação</span></div>${linhas}</div>
    ${previa ? `<p class="sm mut">Clique numa pessoa para ver o cálculo e lançar descontos ou acréscimos. "Atualizar a prévia" refaz o cálculo com os resultados e promoções de agora e mantém os ajustes.</p>` : `<p class="sm mut">Prazo de resposta: ${F.prazo_dias} dias. Quem contestou aparece com o motivo; corrija e reenvie só para essa pessoa.</p>`}`;
}

async function preparar(render, atualizar) {
  let C; try { C = await calcularMes(UI.mes, { sto: true, closers: true, contas: true }); } catch (e) { return toast('Não foi possível calcular: ' + e.message); }
  const mes = `${UI.mes}-01`;
  if (!atualizar) { const { error } = await sb.from('folha_meses').insert({ mes, status: 'aberta', prazo_dias: 3 }); if (error) return toast(error.message); }
  const gente = C.pessoas.filter((x) => x.regraOk);
  const linhas = gente.map((x) => { const velho = ITENS.find((i) => i.pessoa === x.pessoa); const calc = fotoDe(x); const aj = velho?.ajustes || [];
    return { mes, pessoa: x.pessoa, perfil_id: x.perfil_id, nome: x.nome, papel: x.papel, equipe: x.equipe, calculo: calc, ajustes: aj, total: totalDe(calc, aj), status: 'previa', atualizado_em: new Date().toISOString() }; });
  const { error } = await sb.from('folha_itens').upsert(linhas, { onConflict: 'mes,pessoa' });
  if (error) return toast(error.message);
  toast(atualizar ? 'Prévia atualizada.' : `Folha preparada com ${linhas.length} pessoas.${C.regraOk ? '' : ' Os agentes ficaram de fora: a regra salarial ainda não foi cadastrada.'}`); render();
}

function abrirItem(id, render) {
  const i = ITENS.find((x) => x.id === id); if (!i) return;
  const c = i.calculo, edit = i.status === 'previa' || i.status === 'contestada';
  const aj = [...(i.ajustes || [])];
  const desenhar = () => {
    $('#foaj').innerHTML = aj.length ? aj.map((a, k) => `<div class="row" style="gap:8px;padding:6px 0;border-bottom:1px solid var(--ln)"><span class="tag ${a.tipo === 'desconto' ? 'co' : 'ok'}">${a.tipo === 'desconto' ? 'Desconto' : 'Acréscimo'}</span><span class="sm" style="flex:1"><b>${esc(a.motivo)}</b>${a.descricao ? ' · ' + esc(a.descricao) : ''}</span><b>${a.tipo === 'desconto' ? '− ' : '+ '}${brl(a.valor)}</b>${edit ? `<button type="button" class="lgh" data-ajx="${k}">remover</button>` : ''}</div>`).join('') : '<p class="sm mut" style="margin:4px 0">Nenhum ajuste.</p>';
    $('#fotot').textContent = brl(totalDe(c, aj));
  };
  modal(`<h2>${esc(i.nome)}</h2><p class="sm mut" style="margin-top:0">${i.papel}${i.equipe ? ' · ' + esc(i.equipe) : ''} · ${nomeMes(UI.mes)}${i.versao > 1 ? ` · versão ${i.versao}` : ''}</p>
    <div class="hcal"><div><span>Salário fixo</span><b>${c.fixo != null ? brl(c.fixo) : '—'}</b></div><div><span>Comissão <small class="mut">(${esc(String(c.explica || '').replace(/^fixo [^+]*\+ /, ''))})</small></span><b>${brl(c.comissao - (c.extras || []).reduce((s, e) => s + e.valor, 0))}</b></div>${(c.extras || []).map((e) => `<div><span>${esc(e.nome)} <small class="mut">${esc(e.como)}</small></span><b>${brl(e.valor)}</b></div>`).join('')}
    ${(c.promos || []).map((p) => `<div><span>${esc(p.nome)} <small class="mut">${esc(p.detalhe || '')}${p.status === 'validada' ? '' : ' · em validação, fora do total'}</small></span><b>${p.status === 'validada' ? brl(p.valor) : `<span class="mut">${brl(p.valor)}</span>`}</b></div>`).join('')}
    ${(c.descontos || []).map((d) => `<div><span>Ocorrência · ${esc(d.nome)} <small class="mut">${d.data.slice(8, 10)}/${d.data.slice(5, 7)}</small></span><b>− ${brl(d.valor)}</b></div>`).join('')}
    <div><span>Cálculo</span><b>${brl(c.total)}</b></div></div>
    <div class="lbl" style="margin:14px 0 4px">Ajustes</div><div id="foaj"></div>
    ${edit ? `<form class="form" id="foajf" style="margin-top:10px"><div class="fr"><label class="f">Tipo<select id="ajt"><option value="desconto">Desconto</option><option value="acrescimo">Acréscimo</option></select></label><label class="f">Motivo<select id="ajm">${MOTIVOS.desconto.map((m) => `<option>${m}</option>`).join('')}</select></label><label class="f">Valor (R$)<input id="ajv" inputmode="decimal"></label></div>
      <label class="f">Descrição<input id="ajd" placeholder="Ex.: falta em 12/12"></label><button class="btn s">Adicionar ajuste</button></form>` : ''}
    <div class="hcal" style="margin-top:12px"><div class="tot"><span>Total a receber</span><b id="fotot"></b></div></div>
    ${i.contestacao ? `<div class="note" style="margin-top:12px"><b>Contestação:</b> ${esc(i.contestacao)}</div>` : ''}
    ${i.respondida_em && i.status === 'confirmada' ? `<p class="sm mut">Confirmado em ${fdt(new Date(i.respondida_em).toLocaleString('sv').replace(' ', 'T'))}.</p>` : ''}
    <div class="foot"><button type="button" class="btn" data-close>Fechar</button>${edit ? `<button class="btn p" id="fosalva">${i.status === 'contestada' ? 'Salvar e reenviar' : 'Salvar ajustes'}</button>` : ''}</div>`, true);
  desenhar();
  if (!edit) return;
  $('#ajt').onchange = (ev) => { $('#ajm').innerHTML = MOTIVOS[ev.target.value].map((m) => `<option>${m}</option>`).join(''); };
  $('#foaj').onclick = (ev) => { const k = ev.target.closest('[data-ajx]')?.dataset.ajx; if (k != null) { aj.splice(+k, 1); desenhar(); } };
  $('#foajf').addEventListener('submit', (ev) => {
    ev.preventDefault(); const v = +String($('#ajv').value).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    if (!v || v <= 0) return toast('Informe o valor.');
    aj.push({ tipo: $('#ajt').value, motivo: $('#ajm').value, descricao: $('#ajd').value.trim(), valor: Math.round(v * 100) / 100 });
    $('#ajv').value = ''; $('#ajd').value = ''; desenhar();
  });
  $('#fosalva').onclick = async () => {
    const dados = { ajustes: aj, total: totalDe(c, aj), atualizado_em: new Date().toISOString() };
    if (i.status === 'contestada') {
      const hist = [...(c.historico || []), { versao: i.versao, contestacao: i.contestacao, total: +i.total, em: i.respondida_em }];
      Object.assign(dados, { status: 'enviada', versao: i.versao + 1, enviada_em: new Date().toISOString(), prazo: new Date(Date.now() + F.prazo_dias * 864e5).toISOString(), respondida_em: null, contestacao: null, calculo: { ...c, historico: hist } });
      await sb.from('folha_meses').update({ status: 'disparada' }).eq('mes', `${UI.mes}-01`);
    }
    const { error } = await sb.from('folha_itens').update(dados).eq('id', i.id); if (error) return toast(error.message);
    closeM(); toast(i.status === 'contestada' ? `Reenviado para ${i.nome}.` : 'Ajustes salvos.'); render();
  };
}

async function disparar(render) {
  const com = ITENS.filter((i) => i.perfil_id), sem = ITENS.filter((i) => !i.perfil_id);
  if (!com.length) return toast('Ninguém da folha tem conta no sistema para receber a confirmação.');
  if (!confirm(`Disparar a confirmação de ${nomeMes(UI.mes)} para ${com.length} pessoa${com.length > 1 ? 's' : ''}?${sem.length ? `\n${sem.length} sem conta no sistema não recebem.` : ''}\nDepois disso os valores ficam congelados; só dá para corrigir quem contestar.`)) return;
  const agora = new Date(), prazo = new Date(agora.getTime() + (F.prazo_dias || 3) * 864e5).toISOString();
  const { error } = await sb.from('folha_itens').update({ status: 'enviada', enviada_em: agora.toISOString(), prazo }).eq('mes', `${UI.mes}-01`).eq('status', 'previa').not('perfil_id', 'is', null);
  if (error) return toast(error.message);
  await sb.from('folha_meses').update({ status: 'disparada', disparada_em: agora.toISOString() }).eq('mes', `${UI.mes}-01`);
  toast('Confirmação disparada.'); render();
}

export async function acoesFolha(e, ctx, render) {
  if (ctx.rota !== 'folha') return;
  if (e.type === 'change' && e.target.id === 'fomes') { UI.mes = e.target.value; return render(); }
  if (e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'foprep') return preparar(render, false);
  if (b.id === 'forecalc') return preparar(render, true);
  if (b.id === 'fodisp') return disparar(render);
  if (b.dataset.foit) return abrirItem(b.dataset.foit, render);
}
