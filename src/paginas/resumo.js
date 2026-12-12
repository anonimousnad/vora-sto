/* Resumo do dia: produtividade por equipe, faixas, discagens por hora, closers e pontos de atenção (alertas) */
import { atualizarPromocoes, CONQUISTADA } from '../promogera.js';
import { rei as titRei, tituloPromo } from '../titulo.js';
import { sb, tudo } from '../sb.js';
import { afastados } from '../ausentes.js';
import { $, esc, hm, fd, fdy, WDL, dow, addD, nf, today, pl, ic, MES, lembrar } from '../ui.js';

const UI = lembrar('resumo', { dia: null }, ['dia']);
let HORAS = Array(14).fill(0);
const N = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const fdt = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
async function todas(q) { const out = []; let de = 0; for (;;) { const { data, error } = await q().range(de, de + 999); if (error) throw error; out.push(...data); if (data.length < 1000) return out; de += 1000; } }

export async function paginaResumo(ctx) {
  const perfil = ctx.perfil.perfil, admin = perfil === 'admin';
  let eq, ag, ld, cf, ap, fb, so;
  try {
    [eq, ag, ld, cf, ap] = await Promise.all([
      sb.from('equipes').select('*').eq('ativo', true).order('ordem'),
      sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, ativo, ordem, entrada').order('ordem'),
      sb.from('liderancas').select('*'),
      sb.from('configuracoes').select('*'),
      sb.from('apuracao_dia').select('data').order('data'),
    ]);
    for (const r of [eq, ag, ld, cf, ap]) if (r.error) throw r.error;
    [fb, so] = await Promise.all([sb.from('feedbacks').select('id, agente_id, status, prazo, aplicado_em, atribuido_a, conteudo, criado_em'), sb.from('solicitacoes').select('*').eq('status', 'aberta')]);
  } catch (e) { return `<div class="card">Não foi possível carregar o resumo: ${esc(e.message)}</div>`; }
  const cfg = Object.fromEntries(cf.data.map((x) => [x.chave, x.valor]));
  const datas = ap.data.map((x) => x.data);
  if (!UI.dia) UI.dia = datas[datas.length - 1] || today();
  const d = UI.dia, i = datas.indexOf(d), prev = i > 0 ? datas[i - 1] : null;
  const pd = await todas(() => sb.from('produtividade_dia').select('*').in('data', [d, prev].filter(Boolean)).order('data').order('agente_id'));
  const M = {}; for (const x of pd) (M[x.data] ??= {})[x.agente_id] = x;
  const escopo = ctx.escopo;
  const vis = (a) => !escopo || (a.equipe_id || a.escopo_equipe_id) === escopo;
  const ags = ag.data.filter((a) => a.papel === 'agente' && a.ativo && vis(a));
  const AF = await afastados(), emAlerta = (a) => !AF.has(a.id);   // de férias/afastado: fora do ritmo e dos alertas
  const cls = ag.data.filter((a) => a.papel === 'closer' && a.ativo && vis(a));
  const baixa = +(cfg.faixa_baixa_min ?? 90) * 60, alta = +(cfg.faixa_alta_min ?? 180) * 60;
  const faixa = (t) => (t < baixa ? 'Baixa' : t >= alta ? 'Alta' : 'Intermediária');
  const fx = (lst) => { const f = { Baixa: 0, 'Intermediária': 0, Alta: 0, sem: 0 }; lst.forEach((a) => { const m = M[d]?.[a.id]; if (m) f[faixa(m.tempo)]++; else if (emAlerta(a)) f.sem++; }); return f; };
  const stack = (f) => `<div class="stackbar">${[['Baixa', 'var(--co)'], ['Intermediária', '#8B88A0'], ['Alta', 'var(--gr)']].map(([k, c]) => f[k] ? `<div style="flex:${f[k]};background:${c}">${f[k]}</div>` : '').join('')}</div>`;
  const soma = (lst, dia) => { const t = { t: 0, c: 0, a: 0, d: 0, n: 0 }; lst.forEach((a) => { const m = M[dia]?.[a.id]; if (m) { t.t += m.tempo; t.c += m.contatos; t.a += m.atendidas; t.d += m.discagens; t.n++; } }); return t; };
  HORAS = Array(14).fill(0); ags.forEach((a) => (M[d]?.[a.id]?.horas || []).forEach((v, k) => (HORAS[k] += v)));
  const AG = (id) => ag.data.find((a) => a.id === id);
  const eqDe = (a) => a?.equipe_id || a?.escopo_equipe_id;
  const stF = (f) => f.status === 'aplicado' ? 'Aplicado' : f.status === 'cancelado' ? 'Cancelado' : f.prazo && new Date(f.prazo) < new Date() ? 'Vencido' : 'Pendente';
  const fbs = fb.error ? [] : fb.data.filter((f) => f.status !== 'cancelado');
  const ini7 = Date.now() - 7 * 864e5;

  // ---- dados do mês: resultados, metas, qualidade e habilidades ----
  const mesAtual = today().slice(0, 7);
  const desde90 = new Date(Date.now() - 90 * 864e5).toLocaleDateString('sv');
  const [rcR, rrR, ocR, hbR, avR, ultR] = await Promise.all([
    tudo(() => sb.from('resultados_contas').select('agente_id, equipe_id, cadencia, faturamento, data').eq('mes', mesAtual + '-01').order('id')),
    sb.from('resultados_resumo').select('chave, valor').eq('mes', mesAtual + '-01'),
    perfil === 'closer' ? Promise.resolve({ data: [] }) : sb.from('ocorrencias').select('agente_id, providencia, aplicada_em, data_auditoria').gte('data_auditoria', mesAtual + '-01'),
    sb.from('habilidades').select('id, nome').order('ordem'),
    tudo(() => sb.from('avaliacoes_habilidade').select('agente_id, habilidade_id, nota, origem, data, criado_em').order('data').order('criado_em').order('id')),
    tudo(() => sb.from('resultados_contas').select('agente_id, data').gte('data', desde90).not('agente_id', 'is', null).order('data', { ascending: false }).order('id')),
  ]);
  // contas de hoje (sempre o dia atual, não o dia da produtividade): quantas, de quem e de que equipe
  const hojeC = today(), { data: CD } = await sb.from('resultados_contas').select('agente_id, equipe_id, hora').eq('data', hojeC).not('agente_id', 'is', null);
  const contasDia = (() => {
    const L = CD || [], eqN = (id) => eq.data.find((e) => e.id === id)?.nome || 'Sem equipe', agN = (id) => ag.data.find((a) => a.id === id)?.nome || '—';
    const porEq = eq.data.map((e) => ({ e, n: L.filter((r) => r.equipe_id === e.id).length })).filter((x) => x.n);
    const meus = L.filter((r) => { const a = ag.data.find((x) => x.id === r.agente_id); return !escopo || (a && vis(a)) || r.equipe_id === escopo; });
    const porAg = {}; for (const r of meus) { (porAg[r.agente_id] ??= { id: r.agente_id, eq: r.equipe_id, n: 0, h: [] }).n++; if (r.hora) porAg[r.agente_id].h.push(String(r.hora).slice(0, 5)); }
    const lista = Object.values(porAg).sort((a, b) => b.n - a.n || agN(a.id).localeCompare(agN(b.id)));
    return `<div class="card mb"><div class="row" style="gap:10px;flex-wrap:wrap"><h2 style="margin:0">Contas de hoje</h2><span class="tag ${L.length ? 'ok' : 'ln'}" style="font-size:13px">${L.length} conta${L.length === 1 ? '' : 's'}</span><span class="sp"></span>
      ${porEq.map((x) => `<span class="sm"><b>${esc(x.e.nome)}</b> ${x.n}</span>`).join('<span class="mut">·</span>')}</div>
      ${lista.length ? `<div class="list" style="margin-top:8px">${lista.map((x) => `<div class="li"><span class="av sm">${esc(agN(x.id).slice(0, 2).toUpperCase())}</span><div class="tx"><b class="sm">${esc(agN(x.id))}</b> <span class="sm mut">· ${esc(eqN(x.eq))}${x.h.length ? ' · ' + x.h.sort().join(', ') : ''}</span></div><b>${x.n}</b></div>`).join('')}</div>` : `<p class="sm mut" style="margin:8px 0 0">Nenhuma conta hoje${escopo ? ' na sua equipe' : ''} até agora.</p>`}</div>`;
  })();
  const RC = rcR.data || [], RES = Object.fromEntries((rrR.data || []).map((x) => [x.chave, x.valor])), OC = ocR.data || [];
  const metaEq = (e) => { const k = Object.keys(RES).find((k) => k.startsWith('meta_equipe:') && N(k.slice(12)).split(' ')[0] === N(e.nome).split(' ')[0]); return k ? +RES[k] : null; };
  // dias úteis do mês (seg–sex) e quantos já passaram, para o ritmo esperado
  const [yy, mm] = mesAtual.split('-').map(Number); const ultDia = new Date(yy, mm, 0).getDate(); let duTot = 0, duPass = 0;
  for (let k = 1; k <= ultDia; k++) { const iso = `${mesAtual}-${String(k).padStart(2, '0')}`; const w = dow(iso); if (w >= 1 && w <= 5) { duTot++; if (iso <= today()) duPass++; } }
  const notaAt = (agId, hId) => { const l = (avR.data || []).filter((x) => x.agente_id === agId && x.habilidade_id === hId); const aj = l.filter((x) => x.origem === 'ajuste').pop(); const rb = l.filter((x) => x.origem === 'rubrica').pop(); return aj ? +aj.nota : rb ? +rb.nota : null; };
  const gapDe = (lst) => { const r = (hbR.data || []).map((h) => { const v = lst.map((a) => notaAt(a.id, h.id)).filter((x) => x != null); return { h, m: v.length ? v.reduce((p, q) => p + q, 0) / v.length : null, n: v.length }; }).filter((x) => x.m != null).sort((p, q) => p.m - q.m); return r[0] || null; };
  const ocSt = (o) => !o.providencia ? 'dec' : o.providencia === 'Sem providência' || o.aplicada_em ? 'ok' : 'apl';

  const team = (e) => {
    const ea = ags.filter((a) => a.equipe_id === e.id), t = soma(ea, d), f = fx(ea), l = ld.data.find((x) => x.equipe_id === e.id);
    const fs = fbs.filter((x) => eqDe(AG(x.agente_id)) === e.id);
    const lv = l ? fs.filter((x) => x.atribuido_a === 'lid:' + l.id) : [];
    const lvV = lv.filter((x) => stF(x) === 'Vencido').length, lvP = lv.filter((x) => stF(x) === 'Pendente').length;
    return `<div class="card"><div class="row"><h2 style="margin:0">${esc(e.nome)}</h2><span class="sp"></span><span class="sm mut">${t.n} de ${ea.length} com atividade</span></div>
    ${!datas.includes(d) ? `<div class="note" style="margin:14px 0">Nenhum dado de produtividade para ${fdy(d)}.</div>` : `<div class="mini"><div><b>${hm(t.t)}</b><span>tempo falado</span></div><div><b>${hm(t.n ? t.t / t.n : null)}</b><span>média por agente</span></div><div><b>${nf(t.d)}</b><span>discagens</span></div><div><b>${nf(t.c)}</b><span>contatos reais</span></div></div>
    <div class="sm mut" style="margin-bottom:6px">Faixa de produtividade</div>${stack(f)}
    <div class="legend" style="margin-top:6px"><span>Baixa ${f.Baixa}</span><span>Intermediária ${f['Intermediária']}</span><span>Alta ${f.Alta}</span><span>Sem registros ${f.sem}</span></div>`}
    <dl class="lines"><div><dt>Resultado do mês</dt><dd>${(() => { const n = RC.filter((r) => r.equipe_id === e.id).length, m = metaEq(e); const esp = m ? Math.round(m * duPass / Math.max(duTot, 1)) : null; return `${n} conta${n !== 1 ? 's' : ''}${m ? ` · ${Math.round(n / m * 100)}% da meta (${m})` : ''}${esp != null ? (n >= esp ? ' · <span class="tag ok">no ritmo</span>' : ` · <span class="tag co">${esp - n} abaixo do ritmo</span>`) : ''}`; })()}</dd></div>
    <div><dt>Cadência</dt><dd>${(() => { const c = RC.filter((r) => r.equipe_id === e.id && r.cadencia != null); if (!c.length) return '—'; const m = c.reduce((s, r) => s + r.cadencia, 0) / c.length; return `${m.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias em média${m > +(cfg.alerta_cadencia_dias ?? 7) ? ' <span class="tag co">follow-up longo</span>' : ''}`; })()}</dd></div>
    <div><dt>Feedbacks</dt><dd>${pl(fs.filter((x) => x.aplicado_em && new Date(x.aplicado_em) > ini7).length, 'aplicado', 'aplicados')} em 7 dias · ${pl(fs.filter((x) => stF(x) === 'Pendente').length, 'pendente', 'pendentes')} · ${pl(fs.filter((x) => stF(x) === 'Vencido').length, 'vencido', 'vencidos')}</dd></div>
    ${perfil === 'closer' ? '' : `<div><dt>Qualidade</dt><dd>${(() => { const o = OC.filter((x) => AG(x.agente_id)?.equipe_id === e.id); const dec = o.filter((x) => ocSt(x) === 'dec').length, ap = o.filter((x) => ocSt(x) === 'apl').length; return `${pl(o.length, 'ocorrência', 'ocorrências')} no mês${dec ? ` · ${dec} a decidir` : ''}${ap ? ` · ${ap} a aplicar` : ''}`; })()}</dd></div>`}
    <div><dt>Habilidades</dt><dd>${(() => { const g = gapDe(ea); return g ? `gap: ${esc(g.h.nome.toLowerCase())} (média ${g.m.toLocaleString('pt-BR', { maximumFractionDigits: 1 })})` : 'sem avaliações ainda'; })()}</dd></div>
    <div><dt>Head</dt><dd>${l ? esc(l.nome) + ' · ' + (lvV ? `<span class="tag co">${lvV} vencido${lvV > 1 ? 's' : ''}</span>` : lvP ? `${lvP} pendente${lvP > 1 ? 's' : ''}` : '<span class="tag ok">em dia</span>') : '—'}</dd></div></dl></div>`;
  };

  const equipes = eq.data.filter((e) => !escopo || e.id === escopo);
  // ---- pontos de atenção (alertas), resumidos por equipe ----
  const alertas = [];
  const alertaCad = +(cfg.alerta_cadencia_dias ?? 7);
  const EQN = (id) => eq.data.find((e) => e.id === id)?.nome || 'sem equipe';
  const lista = (nomes) => nomes.length <= 1 ? nomes.join('') : nomes.slice(0, -1).join(', ') + ' e ' + nomes[nomes.length - 1];
  const porEquipe = (itens) => { const g = {}; itens.forEach((x) => (g[eqDe(x.a)] ??= []).push(x)); return Object.entries(g); };
  const n1 = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  // (alertas de produtividade saíram do resumo: aqui ficam só resultado, cadência e acompanhamento)

  // cadência do mês
  const porAg = {}; for (const r of RC) if (r.agente_id && r.cadencia != null) { const x = (porAg[r.agente_id] ??= { s: 0, n: 0 }); x.s += r.cadencia; x.n++; }
  const cadAlta = Object.entries(porAg).map(([id, x]) => ({ a: AG(id), m: x.s / x.n })).filter((x) => x.a && vis(x.a) && emAlerta(x.a) && x.m > alertaCad);
  porEquipe(cadAlta).forEach(([e, l]) => { const med = l.reduce((s, x) => s + x.m, 0) / l.length;
    alertas.push({ tp: 'Cadência', cor: '', tx: `${lista(l.map((x) => x.a.nome))} (${EQN(e)}) ${l.length > 1 ? 'estão' : 'está'} com cadência média de ${n1(med)} dias no mês. Para voltar ao limite de ${alertaCad} dias, o follow-up precisa encurtar ${n1(med - alertaCad)} dia${med - alertaCad >= 2 ? 's' : ''}.`, sub: 'resultados do mês' }); });
  // (equipe abaixo do ritmo da meta: fica no card Projeção do mês)
  // resultado individual: agentes abaixo do ritmo da referência
  const refI = +(cfg.meta_individual ?? 7), espI = refI * duPass / Math.max(duTot, 1);
  if (RC.length) porEquipe(ags.filter(emAlerta).map((a) => ({ a, n: RC.filter((r) => r.agente_id === a.id).length })).filter((x) => x.n < Math.floor(espI))).forEach(([e, l]) => {
    const med = l.reduce((s, x) => s + x.n, 0) / l.length;
    alertas.push({ tp: 'Resultado', cor: 'g', tx: `${lista(l.map((x) => x.a.nome))} (${EQN(e)}) ${l.length > 1 ? 'estão' : 'está'} com média de ${n1(med)} conta${med === 1 ? '' : 's'} no mês; pelo ritmo da referência de ${refI} deveria${l.length > 1 ? 'm' : ''} ter ${Math.floor(espI)}. ${l.length > 1 ? 'Precisam' : 'Precisa'} de mais ${n1(refI - med)} conta${refI - med >= 2 ? 's' : ''} até o fim do mês.`, sub: 'referência individual' }); });
  if (admin) { const { count } = await sb.from('apuracao_pendencias').select('*', { count: 'exact', head: true }); if (count) alertas.unshift({ tp: 'Pendências', cor: '', tx: `${count} ramal(is)/vínculo(s) em análise na leitura dos CSVs.`, sub: '<a href="#alertas">resolver em Pendências</a>' }); }

  // ---- minhas pendências (head e closer) ----
  let minhas = '';
  const minhaAtr = perfil === 'lider' ? 'lid:' + ctx.perfil.lideranca_id : perfil === 'closer' ? 'clo:' + ctx.perfil.agente_id : null;
  if (minhaAtr) {
    const fp = fbs.filter((f) => f.atribuido_a === minhaAtr && f.status === 'pendente').sort((a, b) => (a.prazo || '').localeCompare(b.prazo || ''));
    const ac = (so.data || []).filter((x) => x.para === minhaAtr && x.tipo === 'acomp');
    const it = [...fp.map((f) => `<div class="li"><span class="dot ${stF(f) === 'Vencido' ? '' : 'g'}"></span><div class="tx"><b class="sm">Aplicar card · ${esc(AG(f.agente_id)?.nome || '')}</b> <span class="tag ${stF(f) === 'Vencido' ? 'co' : 'ln'}">${stF(f)}</span><div class="sm mut">${esc(f.conteudo?.ideia || '')}${f.prazo ? ' · prazo ' + fdt(f.prazo) : ''}</div></div><div class="ac"><a class="btn s" href="#feedbacks">Abrir feedbacks</a></div></div>`),
      ...ac.map((x) => `<div class="li"><span class="dot g"></span><div class="tx"><b class="sm">Acompanhar · ${esc(AG(x.agente_id)?.nome || '')}</b><div class="sm mut">${esc(x.texto)}${x.prazo ? ' · prazo ' + fdy(x.prazo) : ''}</div></div><div class="ac"><a class="btn s" href="#feedbacks">Abrir feedbacks</a></div></div>`)];
    minhas = `<div class="card mb mp"><div class="row"><h2 style="margin:0">Minhas pendências</h2>${it.length ? `<span class="tag co">${it.length}</span>` : ''}</div>${it.length ? `<div class="list">${it.join('')}</div>` : '<div class="empty">Nada pendente.</div>'}</div>`;
  }

  // ---- zerados: no mês e mais de 5 dias sem vender (estratégico: quem precisa de atenção agora) ----
  const hoje0 = today(), ult = {}; for (const r of ultR.data || []) if (r.data && !ult[r.agente_id]) ult[r.agente_id] = r.data;
  const diasDe = (iso) => Math.round((new Date(hoje0 + 'T12:00:00') - new Date(iso + 'T12:00:00')) / 864e5);
  const doMes = new Set(RC.map((r) => r.agente_id));
  const zerados = ags.filter((a) => emAlerta(a) && !doMes.has(a.id)), parados = ags.filter((a) => emAlerta(a) && doMes.has(a.id) && ult[a.id] && diasDe(ult[a.id]) > 5).sort((a, b) => ult[a.id].localeCompare(ult[b.id]));
  const pill = (a, txt) => `<a class="svp" href="#agente" data-ficha="${a.id}"><b>${esc(a.nome)}</b><span>${txt}</span></a>`;
  const porEq = (l, f) => equipes.map((e) => [e, l.filter((a) => eqDe(a) === e.id)]).filter(([, x]) => x.length).map(([e, x]) => `<div class="sveq"><span class="sm mut">${esc(e.nome)}</span><div class="svl">${x.map(f).join('')}</div></div>`).join('');
  const semVenda = (zerados.length || parados.length) ? `<div class="card mb"><div class="row"><h2 style="margin:0">Zerados</h2><span class="sp"></span><span class="sm mut">mês de ${MES[+mesAtual.slice(5) - 1]}</span></div>
    <div class="grid g2" style="margin-top:10px"><div><div class="row" style="gap:8px"><b>No mês</b><span class="tag co">${zerados.length}</span></div>
      ${zerados.length ? porEq(zerados, (a) => pill(a, a.entrada && a.entrada >= mesAtual + '-01' ? `entrou em ${fdy(a.entrada).slice(0, 5)}` : ult[a.id] ? `última venda há ${diasDe(ult[a.id])} dias` : 'sem venda nos últimos 90 dias')) : '<p class="sm mut">Todos já venderam no mês.</p>'}</div>
    <div><div class="row" style="gap:8px"><b>Há mais de 5 dias</b><span class="tag yl">${parados.length}</span></div>
      ${parados.length ? porEq(parados, (a) => pill(a, `${diasDe(ult[a.id])} dias · última em ${fdy(ult[a.id]).slice(0, 5)}`)) : '<p class="sm mut">Ninguém parado há mais de 5 dias.</p>'}</div></div></div>` : '';

  // ---- projeção do mês por equipe: ritmo atual, % da meta projetada e quantas contas por dia faltam ----
  const [duR, prR] = await Promise.all([sb.from('dias_uteis_mes').select('dias').eq('mes', mesAtual + '-01').maybeSingle(), sb.from('promocoes').select('*').eq('ativo', true)]);
  let msTot = 0, msPass = 0;
  for (let k = 1; k <= ultDia; k++) { const iso = `${mesAtual}-${String(k).padStart(2, '0')}`; if (dow(iso) !== 0) { msTot++; if (iso < hoje0) msPass++; } }
  const dTot = duR.data?.dias || msTot, dPass = Math.round(dTot * msPass / Math.max(msTot, 1)), dFalta = Math.max(dTot - dPass, 0);
  const linhaProj = (nome, n, m) => {
    const proj = dPass ? Math.round(n / dPass * dTot) : null, pm = m && proj != null ? Math.round(proj / m * 100) : null, porDia = m && n < m && dFalta && (pm == null || pm < 100) ? Math.ceil((m - n) / dFalta) : null;
    const larg = (v) => Math.min(100, m ? v / m * 100 : 0);
    return `<div class="pjr"><div class="row" style="gap:8px"><b>${esc(nome)}</b><span class="sp"></span><span class="sm">${n} contas${m ? ` de ${m}` : ''}</span></div>
      ${m ? `<div class="pjb" data-tip="Agora: ${n} · Projeção: ${proj ?? '—'} · Meta: ${m}"><i class="ag" style="width:${larg(n)}%"></i><i class="pj" style="width:${larg(proj || 0)}%"></i></div>` : ''}
      <div class="sm ${pm != null && pm < 100 ? '' : 'mut'}">${proj == null ? 'Projeção a partir do 2º dia útil.' : `No ritmo atual fecha com <b>${proj}</b>${pm != null ? ` (${pm}% da meta)` : ''}.`}${porDia ? ` Para bater a meta, precisa de <b>${porDia} conta${porDia > 1 ? 's' : ''} por dia</b> nos ${dFalta} dias úteis que faltam.` : m && n >= m ? ' <span class="tag ok">meta batida</span>' : pm >= 100 ? ' <span class="tag ok">no ritmo da meta</span>' : ''}</div></div>`;
  };
  const eqsProj = equipes.filter((e) => ags.some((a) => eqDe(a) === e.id));
  const projecao = eqsProj.length ? `<div class="card mb"><div class="row"><h2 style="margin:0">Projeção do mês</h2><span class="sp"></span><span class="sm mut">${dPass} de ${dTot} dias úteis</span></div>
    ${eqsProj.map((e) => linhaProj(e.nome, RC.filter((r) => r.equipe_id === e.id).length, metaEq(e))).join('')}
    ${eqsProj.length > 1 ? linhaProj('Empresa', RC.filter((r) => eqsProj.some((e) => e.id === r.equipe_id)).length, eqsProj.reduce((s2, e) => s2 + (metaEq(e) || 0), 0) || null) : ''}</div>` : '';

  // ---- perto de ganhar: rei da semana, campanhas do mês e pote de ouro ----
  const segW = (() => { const x = new Date(hoje0 + 'T12:00:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toLocaleDateString('sv'); })();
  const PR = prR.data || [], camp = PR.filter((x) => x.tipo === 'faixas' && x.inicio && x.fim && x.inicio <= hoje0 && x.fim >= hoje0 && ['agentes', 'closers'].includes(x.alvo || 'agentes')), rei = PR.find((x) => x.tipo === 'rei');
  const desdeC = [segW, ...camp.map((x) => x.inicio)].sort()[0];
  const { data: CW } = await tudo(() => sb.from('resultados_contas').select('agente_id, auxiliar_id, equipe_id, data, faturamento').gte('data', desdeC).lte('data', hoje0).not('agente_id', 'is', null).order('id'));
  const visId = new Set(ags.map((a) => a.id)), nomeAg = (id) => AG(id)?.nome || '';
  const perto = [];
  if (rei) {
    const c = {}; for (const r of (CW || []).filter((r) => r.data >= segW)) { c[r.agente_id] ??= { n: 0, f: 0 }; c[r.agente_id].n++; c[r.agente_id].f += +r.faturamento || 0; }
    const rk = Object.entries(c).sort((a, b) => b[1].n - a[1].n || b[1].f - a[1].f), min = +rei.parametros.minimo || 4;
    if (rk.length) {
      const [lid, lv] = rk[0];
      const quase = rk.slice(1).filter(([id, v]) => visId.has(id) && v.n >= lv.n - 1 && v.n >= min - 1).slice(0, 5);
      perto.push(`<div class="li"><span class="dot"></span><div class="tx"><b class="sm">${lv.n >= min ? titRei(lid) : 'Rei ou rainha'} da semana</b><div class="sm">${lv.n >= min ? `Lidera <b>${esc(nomeAg(lid))}</b> com ${lv.n} contas.` : `Ninguém chegou às ${min} contas ainda; quem mais tem é <b>${esc(nomeAg(lid))}</b> (${lv.n}).`}${quase.length ? ` Na cola: ${quase.map(([id, v]) => `${esc(nomeAg(id))} (${v.n})`).join(', ')}.` : ''}</div></div></div>`);
    }
  }
  for (const k of camp) {
    const fx2 = (k.parametros.faixas || []).slice().sort((a, b) => a.min - b.min), c = {};
    const naCamp = (eq) => !k.equipes?.length || k.equipes.includes(eq);          // sem equipes marcadas = todas
    // quem participa: agentes ou closers (contas em que entrou como auxílio), só os escolhidos na campanha; janela da apuração (período, semana ou dia)
    const clo = k.alvo === 'closers', ini = k.apuracao === 'dia' ? hoje0 : k.apuracao === 'semana' ? (segW > k.inicio ? segW : k.inicio) : k.inicio;
    const quem = (r) => (clo ? r.auxiliar_id : r.agente_id);
    for (const r of (CW || []).filter((r) => r.data >= ini && r.data <= k.fim && naCamp(r.equipe_id) && quem(r))) c[quem(r)] = (c[quem(r)] || 0) + 1;
    const lst = (clo ? cls : ags).filter((a) => (clo || naCamp(eqDe(a))) && (!k.pessoas?.length || k.pessoas.includes(a.id))).map((a) => { const n = c[a.id] || 0; return { a, n, prox: fx2.find((f) => f.min > n), bateu: fx2.filter((f) => f.min <= n).pop() }; });
    const quase = lst.filter((x) => x.prox && x.n > 0).sort((a, b) => (a.prox.min - a.n) - (b.prox.min - b.n) || b.n - a.n).slice(0, 6);
    const bateram = lst.filter((x) => x.bateu).sort((a, b) => b.n - a.n);
    const dr = Math.round((new Date(k.fim + 'T12:00:00') - new Date(hoje0 + 'T12:00:00')) / 864e5);
    const prazo = (k.apuracao === 'dia' ? 'conta por dia · ' : k.apuracao === 'semana' ? 'conta por semana · ' : '') + (clo ? 'closers (auxílios) · ' : '') + (dr <= 0 ? 'termina hoje' : dr === 1 ? 'termina amanhã' : `termina em ${dr} dias (${fdy(k.fim).slice(0, 5)})`);
    const faixasTxt = fx2.map((f) => `${f.min} contas = R$ ${(+f.valor).toLocaleString('pt-BR')}`).join(' · ');
    perto.push(`<div class="li"><span class="dot g"></span><div class="tx"><b class="sm">${esc(k.nome)}</b> <span class="sm mut">${prazo} · ${faixasTxt}</span>
      <div class="sm">${quase.length ? quase.map((x) => `${esc(x.a.nome)}: ${x.n} conta${x.n === 1 ? '' : 's'}, falta${x.prox.min - x.n > 1 ? 'm' : ''} <b>${x.prox.min - x.n}</b> para R$ ${(+x.prox.valor).toLocaleString('pt-BR')}`).join(' · ') : 'Ninguém com conta na campanha ainda.'}</div>
      ${bateram.length ? `<div class="sm mut">Já garantiram: ${bateram.map((x) => `${esc(x.a.nome)} (R$ ${(+x.bateu.valor).toLocaleString('pt-BR')})`).join(', ')}</div>` : ''}</div></div>`);
  }
  // pote de ouro: ranking simples das equipes na semana (sem o desenho do pote)
  let poteCard = '';
  if (['lider', 'diretoria', 'admin'].includes(perfil)) {
    const { data: PO } = await sb.rpc('pote_semana', { p_seg: segW });
    if (PO?.semana) {
      const par = PO.parametros || {}, minP = +par.minimo || 50, l = (PO.equipes || []).filter((e) => perfil !== 'lider' || !escopo || e.id === escopo);
      const brl = (v) => 'R$ ' + Math.round(+v || 0).toLocaleString('pt-BR');
      const doTime = (e) => +e.dias_meta * (+par.cofre_meta || 0) + +e.altos * (+par.cofre_alto || 0);   // quanto a equipe colocou no cofre
      if (l.length) poteCard = `<div class="card mb"><div class="row"><h2 style="margin:0">Pote de ouro</h2><span class="sp"></span><span class="sm mut">mínimo ${minP} pontos</span></div>
        <div class="scroll"><table class="t" style="margin-top:6px"><thead><tr><th></th><th>Equipe</th><th class="n">Pontos</th><th class="n">No cofre</th><th></th></tr></thead><tbody>
        ${l.map((e, i) => `<tr><td class="n" style="width:28px">${i + 1}º</td><td><b>${esc(e.nome)}</b></td><td class="n"><b>${e.pontos}</b></td><td class="n">${brl(doTime(e))}</td>
          <td class="sm ${+e.pontos >= minP ? '' : 'mut'}">${+e.pontos >= minP ? 'bateu o mínimo' : `faltam ${minP - +e.pontos} pontos`}</td></tr>`).join('')}
        </tbody></table></div>${l.length > 1 ? `<div class="sm mut" style="margin-top:6px">Cofre total: ${brl(PO.cofre)}</div>` : ''}</div>`;
    }
  }
  // conquistas dos últimos 7 dias (promoção do dia, da semana…): quem bateu, qual promoção e quando
  await atualizarPromocoes().catch(() => {});
  const { data: CQ } = await sb.from('promo_registros').select('id, status, referencia, detalhe, agente_id, lideranca_id, promocoes(nome, alvo), agentes(nome), liderancas(nome)')
    .eq('mes_pagamento', `${d.slice(0, 7)}-01`).in('status', CONQUISTADA).then((r) => r, () => ({ data: [] }));
  const fimRef = (r) => String(r.referencia || '').split('..').pop().slice(0, 10);
  const conq = (CQ || []).filter((r) => fimRef(r) >= addD(d, -6) && fimRef(r) <= d).sort((a2, b2) => fimRef(b2).localeCompare(fimRef(a2))).slice(0, 8);
  const conqCard = conq.length ? `<div class="card mb"><h2>Promoções conquistadas</h2><div class="list">${conq.map((r) => `<div class="li"><div class="tx"><b class="sm">${esc(r.agentes?.nome || AG(r.agente_id)?.nome || r.liderancas?.nome || (ld.data || []).find((l) => l.id === r.lideranca_id)?.nome || '—')}</b><div class="sm mut">${esc(tituloPromo(r.promocoes?.nome, r.agente_id))}${r.detalhe ? ' · ' + esc(r.detalhe) : ''}</div></div><span class="tag ${r.status === 'validada' ? 'ok' : 'yl'}">${r.status === 'validada' ? 'validada' : 'em validação'}</span></div>`).join('')}</div></div>` : '';
  const pertoCard = perto.length ? `<div class="card mb"><h2>Perto de ganhar</h2><div class="list">${perto.join('')}</div></div>` : '';

  const nomesFx = (k) => ags.filter((a) => M[d]?.[a.id] && faixa(M[d][a.id].tempo) === k).map((a) => esc(a.nome)).join(', ') || '—';
  const f0 = fx(ags);
  const perCtl = `<div class="pc"><button class="btn s" data-rd="-1" aria-label="Dia anterior">${ic('chev', 16)}</button><input type="date" id="rdia" value="${d}" aria-label="Data"><button class="btn s" data-rd="1" aria-label="Próximo dia"><span style="display:inline-flex;transform:rotate(180deg)">${ic('chev', 16)}</span></button></div>`;
  return `<div class="top"><div><h1>Resumo</h1><div class="sub">${WDL[dow(d)][0].toUpperCase() + WDL[dow(d)].slice(1)}, ${fdy(d)}</div></div><div class="ctrls">${perCtl}</div></div>
  ${minhas}
  ${contasDia}
  <div class="grid g2 mb rsm2">${projecao}${pertoCard || poteCard || conqCard ? `<div style="display:flex;flex-direction:column;gap:14px;min-width:0">${(pertoCard + conqCard + poteCard).replace(/class="card mb"/g, 'class="card"')}</div>` : ''}</div>
  ${semVenda}
  <div class="card mb"><div class="row"><h2 style="margin:0">Pontos de atenção</h2><span class="sp"></span>${alertas.length ? `<span class="tag co">${alertas.length}</span>` : ''}</div>${alertas.length ? `<div class="list">${alertas.map((a) => `<div class="li"><span class="dot ${a.cor}"></span><div class="tx"><b class="sm">${esc(a.tx)}</b><div class="sm mut">${esc(a.tp)} · ${a.sub}</div></div></div>`).join('')}</div>` : '<div class="empty">Nenhum ponto de atenção.</div>'}</div>
  <div class="grid g2 mb">${equipes.map(team).join('')}</div>
  <div class="grid g2 mb"><div class="card"><h2>Faixa de produtividade</h2>${stack(f0)}
  <dl class="lines"><div><dt><span class="tag co">Baixa</span></dt><dd>${nomesFx('Baixa')}</dd></div><div><dt><span class="tag">Intermediária</span></dt><dd>${nomesFx('Intermediária')}</dd></div><div><dt><span class="tag dk">Alta</span></dt><dd>${nomesFx('Alta')}</dd></div><div><dt>Sem registros</dt><dd>${ags.filter((a) => !M[d]?.[a.id]).map((a) => esc(a.nome)).join(', ') || '—'}</dd></div></dl>
  <p class="sm mut" style="margin:10px 0 0">Baixa abaixo de ${hm(baixa)}, alta a partir de ${hm(alta)} de tempo falado no dia.</p></div>
  <div class="card" style="display:flex;flex-direction:column"><h2>Discagens por hora</h2><div class="fig" id="fhora" style="flex:1;min-height:220px"></div></div></div>`;
}

export function desenharHoras() {
  const s = $('#fhora'); if (!s) return; const h = HORAS;
  if (!h.some((v) => v)) { s.innerHTML = '<div class="empty">Sem discagens por hora para este dia (dias da planilha antiga não têm esse detalhe).</div>'; return; }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.innerHTML = ''; s.appendChild(svg);
  const draw = () => { const W = s.clientWidth, H = s.clientHeight; if (W < 80 || H < 80) return; const ml = 34, mb = 24, mt = 14, mr = 6, mx = Math.max(...h, 1), top = Math.ceil(mx / 50) * 50, bw = (W - ml - mr) / h.length;
    let g = ''; for (let t = 0; t <= top; t += top / 2) g += `<line x1="${ml}" x2="${W - mr}" y1="${mt + (H - mt - mb) * (1 - t / top)}" y2="${mt + (H - mt - mb) * (1 - t / top)}" stroke="var(--ln)"/><text x="${ml - 6}" y="${mt + (H - mt - mb) * (1 - t / top) + 4}" text-anchor="end" font-size="11.5" fill="var(--mut)">${t}</text>`;
    h.forEach((v, i) => { const bh = (H - mt - mb) * v / top, x = ml + i * bw; g += `<rect x="${x + bw * 0.18}" y="${H - mb - bh}" width="${bw * 0.64}" height="${bh}" rx="2" fill="${v === mx ? '#FF5A3C' : 'var(--mut)'}" opacity="${v === mx ? 1 : 0.55}"/>`; if (W > 520 || i % 2 === 0) g += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="11.5" fill="var(--mut)">${i + 8}h</text>`; });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = g; };
  draw(); new ResizeObserver(draw).observe(s);
}

export function acoesResumo(e, ctx, render) {
  if (ctx.rota !== 'painel') return;
  const t = e.target;
  if (e.type === 'change' && t.id === 'rdia' && t.value) { UI.dia = t.value; return render(); }
  const b = t.closest('button'); if (b?.dataset.rd) { UI.dia = addD(UI.dia, +b.dataset.rd); render(); }
}
