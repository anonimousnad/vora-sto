/* Relatórios: geral, por equipe e por agente — comparação com o período anterior, esforço × resultado,
   cadência, gaps de habilidade e o que precisa ser feito. Base: "Avalie o que importa" (OKRs). */
import { sb } from '../sb.js';
import { afastados } from '../ausentes.js';
import { leadsPorAgente } from './leads.js';
import { esc, hm, fdy, MES, dow, addD, nf, n1, today, lembrar, toast } from '../ui.js';
import { interp, REGRA, comConstancia } from './habilidades.js';
import { lidStats } from './liderancas.js';

const UI = lembrar('relatorios', { tp: 'mes', ref: null, esc: 'geral' }, ['tp', 'ref', 'esc']);
const pct = (a, b) => (b ? ((a - b) / b) * 100 : null);
const dtag = (v) => v == null ? '<span class="mut">—</span>' : `<span class="dl2 ${v >= 0 ? 'up' : 'dn'}">${v >= 0 ? '▲' : '▼'} ${n1(Math.abs(v))}%</span>`;
const brl = (v) => 'R$ ' + Math.round(v || 0).toLocaleString('pt-BR');
const N = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
async function todas(q) { const out = []; let de = 0; for (;;) { const { data, error } = await q().range(de, de + 999); if (error) throw error; out.push(...data); if (data.length < 1000) return out; de += 1000; } }

function periodos(tp, ref) {
  if (tp === 'sem') { const ini = addD(ref, -((dow(ref) + 6) % 7)); const fim = addD(ini, 5); return { ini, fim, aIni: addD(ini, -7), aFim: addD(fim, -7), a2Ini: addD(ini, -14), a2Fim: addD(fim, -14), titulo: `Relatório semanal · ${fdy(ini)} a ${fdy(fim)}`, ant: 'semana anterior', med2: 'Média 2 semanas' }; }
  const [y, m] = ref.split('-').map(Number); const ini = `${y}-${String(m).padStart(2, '0')}-01`; const fim = `${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  const pa = new Date(y, m - 2, 1); const aIni = `${pa.getFullYear()}-${String(pa.getMonth() + 1).padStart(2, '0')}-01`; const aFim = `${pa.getFullYear()}-${String(pa.getMonth() + 1).padStart(2, '0')}-${String(new Date(pa.getFullYear(), pa.getMonth() + 1, 0).getDate()).padStart(2, '0')}`;
  const p2 = new Date(y, m - 3, 1), ym2 = `${p2.getFullYear()}-${String(p2.getMonth() + 1).padStart(2, '0')}`;
  return { ini, fim, aIni, aFim, a2Ini: ym2 + '-01', a2Fim: `${ym2}-${String(new Date(p2.getFullYear(), p2.getMonth() + 1, 0).getDate()).padStart(2, '0')}`, titulo: `Relatório mensal · ${MES[m - 1]} de ${y}`, ant: MES[pa.getMonth()], med2: 'Média 2 meses' };
}

export async function paginaRelatorios(ctx) {
  const perfil = ctx.perfil.perfil;
  if (!UI.ref) UI.ref = today();
  const P = periodos(UI.tp, UI.ref);
  // período ainda em andamento: compara com o mesmo trecho do período anterior (ex.: 1 a 17/12 contra 1 a 17/11)
  { const hj = today(); if (P.ini <= hj && hj < P.fim) {
    const dias = Math.round((new Date(hj + 'T12:00') - new Date(P.ini + 'T12:00')) / 864e5), cut = addD(P.aIni, dias);
    P.aFimCheio = P.aFim; if (cut < P.aFim) P.aFim = cut; P.parcial = true;
    P.a2FimCheio = P.a2Fim; const cut2 = addD(P.a2Ini, dias); if (cut2 < P.a2Fim) P.a2Fim = cut2;
    P.ant = `${P.ant} (até ${fdy(P.aFim).slice(0, 5)})`; P.atual = `Atual (até ${fdy(hj).slice(0, 5)})`; } }
  let eq, ag, ld, cf, rc, rr, pd, hb, av, fb, oc, ra, ldd = [];
  try {
    [eq, ag, ld, cf, hb, av, fb] = await Promise.all([
      sb.from('equipes').select('*').eq('ativo', true).order('ordem'),
      sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, ativo, ordem').order('ordem'),
      sb.from('liderancas').select('*'),
      sb.from('configuracoes').select('*'),
      sb.from('habilidades').select('*').order('ordem'),
      sb.from('avaliacoes_habilidade').select('*').order('data').order('criado_em'),
      sb.from('feedbacks').select('agente_id, status, prazo, conteudo, atribuido_a, aplicado_em, criado_em'),
    ]);
    const mIni = P.a2Ini.slice(0, 8) + '01';
    rc = await todas(() => sb.from('resultados_contas').select('*').gte('data', P.a2Ini).lte('data', P.fim).order('id'));
    rr = await sb.from('resultados_resumo').select('*').gte('mes', mIni).lte('mes', P.fim);
    ldd = await todas(() => sb.from('leads_dia').select('data, agente_id, qtd').gte('data', mIni).lte('data', P.fim).order('data').order('agente_id'));
    pd = await todas(() => sb.from('produtividade_dia').select('data, agente_id, tempo, contatos, atendidas, discagens').gte('data', P.a2Ini).lte('data', P.fim).order('data').order('agente_id'));
    ra = await sb.from('relatorio_acoes').select('*').gte('feito_em', new Date(Date.now() - 120 * 864e5).toISOString());
    oc = perfil === 'closer' ? { data: [] } : await sb.from('ocorrencias').select('agente_id, erro_id, tipo, motivo, data_auditoria, providencia').gte('data_auditoria', P.ini).lte('data_auditoria', P.fim);
  } catch (e) { return `<div class="card">Não foi possível montar o relatório: ${esc(e.message)}</div>`; }
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, x.valor]));
  const metaInd = +(cfg.meta_individual ?? 7), alerta = +(cfg.alerta_cadencia_dias ?? 7);
  const meuEq = perfil === 'lider' ? ld.data.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : perfil === 'closer' ? ctx.escopo : null;
  if (meuEq && UI.esc !== 'geral' && UI.esc !== 'eq:' + meuEq && !(perfil === 'closer' && UI.esc.startsWith('ag:'))) UI.esc = 'eq:' + meuEq;
  const [kind, id] = UI.esc.split(':');
  const todosAg = ag.data.filter((a) => a.papel === 'agente' && a.ativo);
  const ags = kind === 'geral' ? todosAg : kind === 'eq' ? todosAg.filter((a) => a.equipe_id === id) : todosAg.filter((a) => a.id === id);
  const ids = new Set(ags.map((a) => a.id));
  const EQ = (x) => eq.data.find((e) => e.id === x);
  const alvo = kind === 'geral' ? 'Operação' : kind === 'eq' ? EQ(id)?.nome : ags[0]?.nome;
  const noPer = (d, a, b) => d && d >= a && d <= b;
  const R = (a, b) => rc.filter((r) => noPer(r.data, a, b) && (kind === 'geral' ? true : kind === 'eq' ? r.equipe_id === id : ids.has(r.agente_id)));
  const Ra = R(P.ini, P.fim), Rb = R(P.aIni, P.aFim);
  const PD = (a, b) => pd.filter((x) => noPer(x.data, a, b) && ids.has(x.agente_id));
  const Pa = PD(P.ini, P.fim), Pb = PD(P.aIni, P.aFim);
  const somaP = (l) => { const t = { t: 0, c: 0, n: l.length }; l.forEach((x) => { t.t += x.tempo; t.c += x.contatos; }); return t; };
  const sa = somaP(Pa), sb2 = somaP(Pb);
  const conv = (rs) => rs.filter((r) => ['SERMA', 'MASTER'].includes(N(r.origem))).length;
  const res = (mes) => Object.fromEntries((rr.data || []).filter((x) => x.mes.slice(0, 7) === mes).map((x) => [x.chave, x.valor]));
  const leads = (mes) => { const li = leadsPorAgente(ldd, mes); if (li) return ags.reduce((s, a) => s + (li[a.id] || 0), 0); const r = res(mes); return ags.reduce((s, a) => s + (+r['leads:' + N(a.nome)] || 0), 0); };
  // leads do mês anterior só até o mesmo dia quando o mês atual ainda não fechou (por dia, ou proporcional se só houver o total do mês)
  const leadsAnt = (mes) => { if (!P.parcial) return leads(mes);
    const li = ldd.filter((x) => String(x.data).slice(0, 7) === mes); if (li.length) return li.filter((x) => x.data <= P.aFim && ids.has(x.agente_id)).reduce((s, x) => s + x.qtd, 0);
    const tot = leads(mes), dm = +P.aFimCheio.slice(8, 10), d = +P.aFim.slice(8, 10); return tot ? tot * d / dm : tot; };
  const metaEq = (mes, e) => { const r = res(mes); const k = Object.keys(r).find((k) => k.startsWith('meta_equipe:') && N(k.slice(12)).split(' ')[0] === N(e.nome).split(' ')[0]); return k ? +r[k] : null; };
  const metaDe = (mes) => kind === 'geral' ? eq.data.reduce((s, e) => s + (metaEq(mes, e) || 0), 0) : kind === 'eq' ? metaEq(mes, EQ(id)) : metaInd;
  const cadM = (rs) => { const c = rs.filter((r) => r.cadencia != null); return c.length ? c.reduce((s, r) => s + r.cadencia, 0) / c.length : null; };
  const mA = P.ini.slice(0, 7), mB = P.aIni.slice(0, 7);
  const tent = (l) => { const c = l.reduce((s, x) => s + (+x.contatos || 0), 0), d = l.reduce((s, x) => s + (+x.discagens || 0), 0); return c ? d / c : null; };
  // leads até um dia de corte (por dia; ou proporcional quando só houver o total do mês)
  const leadsAte = (mes, fimCut, fimCheio) => { if (!P.parcial || !fimCheio) return leads(mes);
    const li = ldd.filter((x) => String(x.data).slice(0, 7) === mes); if (li.length) return li.filter((x) => x.data <= fimCut && ids.has(x.agente_id)).reduce((s, x) => s + x.qtd, 0);
    const tot = leads(mes); return tot ? tot * +fimCut.slice(8, 10) / +fimCheio.slice(8, 10) : tot; };
  const comCl = (rs) => rs.filter((r) => r.auxiliar_id || r.auxiliar_nome).length;
  // valores de um período: [ini, fim, fim cheio do mês]
  const PER = { a: [P.ini, P.fim, null], b: [P.aIni, P.aFim, P.aFimCheio], c: [P.a2Ini, P.a2Fim, P.a2FimCheio] };
  const met = {
    contas: ([a, b]) => R(a, b).length,
    fat: ([a, b]) => R(a, b).reduce((s, r) => s + (+r.faturamento || 0), 0),
    meta: ([a, b]) => { const m = metaDe(a.slice(0, 7)); return m ? R(a, b).length / m * 100 : null; },
    closer: ([a, b]) => { const rs = R(a, b); return rs.length ? comCl(rs) / rs.length * 100 : null; },
    tent: ([a, b]) => tent(PD(a, b)),
    conv: ([a, b, ch]) => { const l = leadsAte(a.slice(0, 7), b, ch); return l ? conv(R(a, b)) / l * 100 : null; },
    cad: ([a, b]) => cadM(R(a, b)),
  };
  const pctF = (v) => v == null ? '—' : n1(v) + '%', n1F = (v) => v == null ? '—' : n1(v);
  const linhas = [
    ['Contas', 'contas', nf], ['Faturamento', 'fat', brl],
    ...(UI.tp === 'mes' && metaDe(mA) ? [['Meta atingida', 'meta', pctF, true]] : []),
    ['Contas com closer', 'closer', pctF, true], ['Tentativas por contato', 'tent', n1F],
    ...(UI.tp === 'mes' ? [['Conversão', 'conv', pctF, true]] : []),
    ['Cadência média (dias)', 'cad', n1F, false, true],
  ].map(([n, k, f, pp, inv]) => { const b = met[k](PER.b), c = met[k](PER.c), a = met[k](PER.a); return [n, b, a, f, pp, inv, b != null && c != null ? (b + c) / 2 : b ?? c]; });
  const vari = (a, b, pp, inv) => { const v = pp ? (a != null && b != null ? a - b : null) : pct(a, b); if (v == null) return '<span class="mut">—</span>'; const vv = inv ? -v : v; return pp ? `<span class="dl2 ${vv >= 0 ? 'up' : 'dn'}">${v >= 0 ? '▲' : '▼'} ${n1(Math.abs(v))} p.p.</span>` : `<span class="dl2 ${vv >= 0 ? 'up' : 'dn'}">${v >= 0 ? '▲' : '▼'} ${n1(Math.abs(v))}%</span>`; };
  const tab = `<table class="t relcmp"><thead><tr><th></th><th class="n">${esc(P.ant)}</th><th class="n">${esc(P.med2)}${P.parcial ? ' (mesmo trecho)' : ''}</th><th class="n">${esc(P.atual || 'Atual')}</th><th class="n">vs anterior</th><th class="n">vs média</th></tr></thead><tbody>${linhas.map(([n, b, a, f, pp, inv, m]) => `<tr><td>${n}</td><td class="n">${b == null ? '—' : f(b)}</td><td class="n">${m == null ? '—' : f(m)}</td><td class="n"><b>${a == null ? '—' : f(a)}</b></td><td class="n">${vari(a, b, pp, inv)}</td><td class="n">${vari(a, m, pp, inv)}</td></tr>`).join('')}</tbody></table>`;

  // esforço × resultado
  const refCheio = UI.tp === 'sem' ? Math.max(1, Math.ceil(metaInd / 4)) : metaInd;
  // período em andamento: a referência de contas é proporcional aos dias já passados
  const fr = P.parcial ? (Math.round((new Date(today() + 'T12:00') - new Date(P.ini + 'T12:00')) / 864e5) + 1) / (Math.round((new Date(P.fim + 'T12:00') - new Date(P.ini + 'T12:00')) / 864e5) + 1) : 1;
  const refC = Math.max(1, Math.round(refCheio * fr));
  const esfAg = (a) => { const l = Pa.filter((x) => x.agente_id === a.id); return l.length ? l.reduce((s, x) => s + x.tempo, 0) / l.length : null; };
  const base = todosAg.map((a) => { const l = pd.filter((x) => noPer(x.data, P.ini, P.fim) && x.agente_id === a.id); return l.length ? l.reduce((s, x) => s + x.tempo, 0) / l.length : null; }).filter((x) => x != null).sort((p, q) => p - q);
  const med = base.length ? base[Math.floor(base.length / 2)] : null;
  // técnica (média das habilidades avaliadas) × resultado; produtividade só entra para rotina
  const habQ = (hb.data || []).map(comConstancia);
  const habMed = (a) => { const v = habQ.map((k) => { const r = interp(av.data || [], a.id, k); return r.m == null ? null : (r.aj ? +r.aj.nota : r.m); }).filter((x) => x != null); return v.length >= 3 ? v.reduce((p, q) => p + q, 0) / v.length : null; };
  const mdn = (v) => { const o = v.filter((x) => x != null).sort((p, q) => p - q); return o.length ? o[Math.floor(o.length / 2)] : null; };
  const pts = ags.map((a) => { const rs = Ra.filter((r) => r.agente_id === a.id); return { a, esf: esfAg(a), contas: rs.length, cl: rs.length ? rs.filter((r) => r.auxiliar_id || r.auxiliar_nome).length / rs.length * 100 : null, prev: Rb.filter((r) => r.agente_id === a.id).length, cad: cadM(rs), hab: habMed(a), tent: tent(Pa.filter((x) => x.agente_id === a.id)), base: (R(P.aIni, P.aFim).filter((r) => r.agente_id === a.id).length + R(P.a2Ini, P.a2Fim).filter((r) => r.agente_id === a.id).length) / 2 }; });
  // closer com 70% ou mais das contas: pouco volume = mal aproveitado; volume acima da média dos 2 períodos = está somando; senão, dependência
  pts.forEach((p) => { p.clS = p.cl == null || p.cl < 70 ? null : p.contas < refC ? 'mal' : p.contas > p.base ? 'soma' : 'dep'; });
  const CLS = { mal: 'closer mal aproveitado', soma: 'closer somando volume', dep: 'dependente do closer' };
  const medH = REGRA.cons, medT = mdn(todosAg.map((a) => tent(pd.filter((x) => noPer(x.data, P.ini, P.fim) && x.agente_id === a.id))));
  const Q = { ref: [], esf: [], efi: [], at: [], sd: [] }, AF = await afastados();   // de férias/afastado: fora das ações
  pts.forEach((p) => { if (AF.has(p.a.id) || p.hab == null || medH == null) return Q.sd.push(p); const hi = p.hab >= medH, ok = p.contas >= refC; Q[hi && ok ? 'ref' : hi ? 'esf' : ok ? 'efi' : 'at'].push(p); });
  // rotina: quase sem atividade registrada ou poucas tentativas por contato
  const motRot = (p) => [p.esf != null && med != null && p.esf < med * 0.5 ? `pouca atividade registrada (${hm(p.esf)}/dia; meio da operação ${hm(med)})` : '', p.tent != null && medT != null && p.tent < medT * 0.7 ? `poucas tentativas por contato (${n1(p.tent)}; operação ${n1(medT)})` : ''].filter(Boolean).join(' e ');
  const rotina = pts.filter((p) => !AF.has(p.a.id) && motRot(p));
  const nomes = (l) => l.map((p) => esc(p.a.nome)).join(', ') || '—';
  const tH = medH == null ? '—' : n1(medH), fC = `${refC} conta${refC > 1 ? 's' : ''}`;
  const pcl = (p) => p.cl == null ? '' : ` · ${Math.round(p.cl)}% closer${p.clS ? ` (${CLS[p.clS]})` : ''}`;
  const Qd = [['ref', 'Referência', `Técnica a partir de ${tH} e ${fC} ou mais`, 'Base para o que replicar no treino.'], ['esf', 'Técnica sem resultado', `Técnica a partir de ${tH}, mas menos de ${fC}`, 'Investigar o que trava: leads, follow-up e fechamento.'], ['efi', 'Resultado acima da técnica', `Técnica abaixo de ${tH}, mas ${fC} ou mais`, 'Ver quanto vem do closer e desenvolver a técnica para sustentar o resultado.'], ['at', 'Atenção', `Técnica abaixo de ${tH} e menos de ${fC}`, 'Prioridade de treino nas habilidades.']];
  const leit = (p) => p.hab == null || medH == null ? 'Sem avaliação' : Qd.find((q) => Q[q[0]].includes(p))?.[1] || 'Sem avaliação';
  const quad = kind === 'ag' ? '' : `<div class="q4">${Qd.map(([k, n, s, a]) => `<div class="qc ${k}"><div class="qh"><b>${n}</b><span>${s}</span></div><div class="qn">${Q[k].length ? Q[k].map((p) => `<span>${esc(p.a.nome)} <small>técnica ${n1(p.hab)} · ${p.contas} conta${p.contas === 1 ? '' : 's'}${pcl(p)}</small></span>`).join('') : '<span class="mut">ninguém</span>'}</div><div class="qa">${a}</div></div>`).join('')}</div><p class="sm mut" style="margin-top:8px">Como ler: cada agente entra num quadro por duas perguntas — tem técnica? (média das habilidades avaliadas, a partir de ${tH} é técnica boa) e fecha bem? (contas no período, comparadas à referência de ${fC}${P.parcial ? ` até hoje, proporcional à meta de ${refCheio}` : ''}). "% closer" é a parte das contas com auxílio do closer.${Q.sd.length ? ` Sem avaliação de habilidades suficiente (mín. 3) ou afastados: ${nomes(Q.sd)}.` : ''}</p>`;

  // gaps de habilidade
  const hab = (hb.data || []).map(comConstancia);
  // interpretação dos feedbacks (cards e registros dos líderes) por palavras-chave de cada habilidade
  const KW = [['DICCAO', ['DICCAO', 'ENTONACAO', 'TOM DE VOZ', 'RITMO']], ['ESCUTA', ['ESCUTA', 'ESCUTAR', 'OUVIR', 'INTERROMP']], ['PERGUNTAS', ['PERGUNTAS INICIAIS', 'PERGUNTA', 'ABERTURA', 'RAPPORT']], ['INVESTIGA', ['INVESTIGA', 'NECESSIDADE', 'SONDAGEM']], ['OBJEC', ['OBJECAO', 'OBJECOES', 'CONTORN']], ['CRENC', ['CRENCA', 'CRENCAS', 'PNL']], ['APRESENTACAO', ['APRESENTACAO']], ['BENEF', ['BENEFICIO', 'MUNICAO', 'MUNICOES']], ['NEGOCIA', ['NEGOCIA', 'DESCONTO']], ['FECHAMENTO', ['FECHAMENTO', 'FECHAR', 'INTENCIONAL']]];
  const kwDe = (k) => (KW.find(([w]) => N(k.nome).includes(w)) || [null, [N(k.nome)]])[1];
  const FBJ = new Date(addD(P.fim, -60) + 'T00:00');
  const fbI = (fb.data || []).filter((f) => f.agente_id && new Date(f.criado_em) >= FBJ && (f.criado_em || '').slice(0, 10) <= P.fim).map((f) => { const t = N(JSON.stringify(f.conteudo || {}).replace(/<[^>]+>/g, ' ')); return { f, ks: hab.filter((k) => kwDe(k).some((w) => t.includes(w))) }; });
  const fbCont = (aid, k) => fbI.filter((x) => x.f.agente_id === aid && x.ks.includes(k)).length;
  const nota = (a, k) => { const r = interp(av.data || [], a.id, k); return r.m == null ? null : (r.aj ? +r.aj.nota : r.m); };
  const NT = new Map(ags.map((a) => [a.id, new Map(hab.map((k) => [k.id, nota(a, k)]))]));
  const sk = hab.map((k) => { const va = ags.map((a) => [a, NT.get(a.id).get(k.id)]).filter((x) => x[1] != null); const v = va.map((x) => x[1]); const f = fbI.filter((x) => ids.has(x.f.agente_id) && x.ks.includes(k)).length; return { k, n: v.length, m: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, abaixo: v.filter((x) => x < REGRA.dev).length, quem: va.filter((x) => x[1] < REGRA.dev).sort((a, b) => a[1] - b[1]), fb: f }; }).filter((x) => x.n);
  // agentes com mais habilidades abaixo e times com mais dificuldade
  const porAg = ags.map((a) => { const v = [...NT.get(a.id).values()].filter((x) => x != null); return { a, n: v.length, m: v.length ? v.reduce((p, q) => p + q, 0) / v.length : null, ab: v.filter((x) => x < REGRA.dev).length }; }).filter((x) => x.n && x.ab).sort((a, b) => b.ab - a.ab || a.m - b.m).slice(0, 5);
  const porEq = kind !== 'geral' ? [] : eq.data.map((e) => { const ae = ags.filter((a) => a.equipe_id === e.id); const v = ae.flatMap((a) => [...NT.get(a.id).values()].filter((x) => x != null)); const pk = hab.map((k) => { const w = ae.map((a) => NT.get(a.id).get(k.id)).filter((x) => x != null); return [k, w.length ? w.reduce((p, q) => p + q, 0) / w.length : null]; }).filter((x) => x[1] != null).sort((a, b) => a[1] - b[1])[0]; return { e, n: v.length, m: v.length ? v.reduce((p, q) => p + q, 0) / v.length : null, ab: v.filter((x) => x < REGRA.dev).length, pk }; }).filter((x) => x.n).sort((a, b) => a.m - b.m);
  const gaps = sk.slice().sort((a, b) => a.m - b.m || b.fb - a.fb).slice(0, 3);
  const indPior = (k, L = ags) => { const s = k.ind.map((_, i) => { const v = L.map((a) => (av.data || []).filter((x) => x.agente_id === a.id && x.habilidade_id === k.id && x.origem === 'rubrica').pop()).filter((x) => x?.indicadores?.length).map((x) => +x.indicadores[i]); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : 9; }); const mn = Math.min(...s); return mn === 9 ? null : k.ind[s.indexOf(mn)]; };
  const repet = []; ags.forEach((a) => hab.forEach((k) => { const n = fbCont(a.id, k); if (n >= 2) repet.push([a, k, n]); }));
  repet.sort((x, y) => y[2] - x[2]);
  const ultR = (aid, k, f) => (av.data || []).filter((x) => x.agente_id === aid && x.habilidade_id === k.id && x.origem === 'rubrica' && f(x.data));
  const efeito = []; fbI.filter((x) => ids.has(x.f.agente_id) && x.f.status === 'aplicado' && x.f.aplicado_em && x.ks.length).forEach((x) => { const d = String(x.f.aplicado_em).slice(0, 10); x.ks.forEach((k) => { const a0 = ultR(x.f.agente_id, k, (dt) => dt < d).pop(), a1 = ultR(x.f.agente_id, k, (dt) => dt >= d)[0]; efeito.push({ a: ags.find((g) => g.id === x.f.agente_id), k, d, v0: a0 ? +a0.nota : null, v1: a1 ? +a1.nota : null }); }); });
  efeito.sort((x, y) => (y.d > x.d ? 1 : -1));
  const repT = repet.length ? `<h3 style="margin-top:14px">Pontos que se repetem nos feedbacks <span class="sm mut" style="font-weight:400">(últimos 60 dias)</span></h3><dl class="lines lw">${repet.slice(0, 8).map(([a, k, n]) => `<div><dt>${esc(a.nome)}</dt><dd>${esc(k.nome)} · em ${n} feedbacks</dd></div>`).join('')}</dl>` : '';
  const efT = efeito.length ? `<h3 style="margin-top:14px">Efeito dos feedbacks aplicados</h3><table class="t"><thead><tr><th>Agente</th><th>Habilidade</th><th>Aplicado</th><th class="n">Nota antes</th><th class="n">Depois</th><th>Resultado</th></tr></thead><tbody>${efeito.slice(0, 10).map((x) => `<tr><td>${esc(x.a?.nome || '')}</td><td class="sm">${esc(x.k.nome)}</td><td class="sm">${fdy(x.d)}</td><td class="n">${x.v0 == null ? '—' : n1(x.v0)}</td><td class="n">${x.v1 == null ? '—' : n1(x.v1)}</td><td class="sm">${x.v1 == null ? '<span class="mut">aguardando nova avaliação</span>' : x.v0 == null ? 'avaliada depois' : x.v1 > x.v0 + 0.05 ? '<span class="dl2 up">▲ subiu</span>' : x.v1 < x.v0 - 0.05 ? '<span class="dl2 dn">▼ caiu</span>' : 'igual'}</td></tr>`).join('')}</tbody></table><p class="sm mut">A habilidade do feedback é identificada pelo texto (ideia central, tópicos e texto livre).</p>` : '';
  const gapT = gaps.length ? `<p class="sm mut" style="margin-top:0">De onde vem: notas das avaliações de habilidade (0 a 5, última avaliação de cada agente, ou o ajuste manual quando houver) e feedbacks que citam a habilidade. Abaixo de ${n1(REGRA.dev)} = precisa desenvolver.</p>
  <h3>As 3 habilidades mais fracas${kind === 'ag' ? '' : ' do grupo'}</h3><table class="t"><thead><tr><th>Habilidade</th><th class="n">Nota média</th><th class="n">Em feedbacks</th><th>${kind === 'ag' ? 'Ponto mais fraco' : 'Quem está abaixo'}</th></tr></thead><tbody>${gaps.map((x) => `<tr><td><b>${esc(x.k.nome)}</b>${indPior(x.k) ? `<div class="sm mut">Ponto mais fraco: ${esc(indPior(x.k))}</div>` : ''}</td><td class="n">${n1(x.m)}</td><td class="n">${x.fb}</td><td class="sm">${kind === 'ag' ? esc(indPior(x.k) || '—') : x.quem.length ? x.quem.map(([a, v]) => `${esc(a.nome)} <span class="mut">${n1(v)}</span>`).join(', ') : '<span class="mut">ninguém abaixo</span>'}</td></tr>`).join('')}</tbody></table>
  ${kind !== 'ag' && porAg.length ? `<h3 style="margin-top:14px">Agentes que precisam de mais atenção</h3><dl class="lines lw">${porAg.map((x) => `<div><dt>${esc(x.a.nome)}</dt><dd>${x.ab} habilidade${x.ab > 1 ? 's' : ''} abaixo de ${n1(REGRA.dev)} · média ${n1(x.m)}</dd></div>`).join('')}</dl>` : ''}
  ${porEq.length > 1 ? `<h3 style="margin-top:14px">Times: onde está a maior dificuldade</h3><table class="t"><thead><tr><th>Time</th><th class="n">Nota média</th><th class="n">Notas abaixo de ${n1(REGRA.dev)}</th><th>Habilidade mais fraca</th></tr></thead><tbody>${porEq.map((x, i) => `<tr><td><b>${esc(x.e.nome)}</b>${i === 0 ? ' <span class="tag co">mais dificuldade</span>' : ''}</td><td class="n">${n1(x.m)}</td><td class="n">${x.ab} de ${x.n}</td><td class="sm">${x.pk ? `${esc(x.pk[0].nome)} <span class="mut">${n1(x.pk[1])}</span>` : '—'}</td></tr>`).join('')}</tbody></table>` : ''}` : '<p class="sm mut">Sem avaliações de habilidade suficientes para apontar um gap.</p>';

  // ocorrências por tipo
  const { data: er } = await sb.from('erros_catalogo').select('id, curto');
  const ocCat = {}, ocAg = {}; (oc.data || []).filter((o) => ids.has(o.agente_id)).forEach((o) => { const c = o.tipo === 'administrativa' ? (o.motivo || 'Administrativa') : er?.find((e) => e.id === o.erro_id)?.curto || 'Erro'; ocCat[c] = (ocCat[c] || 0) + 1; (ocAg[c] ||= {})[o.agente_id] = (ocAg[c][o.agente_id] || 0) + 1; });
  const ocTop = Object.entries(ocCat).sort((a, b) => b[1] - a[1])[0];

  // leitura e ações
  const resp = [], acoes = [];
  const c = pct(Ra.length, Rb.length);
  resp.push(`${Ra.length} contas${c == null ? '' : ` (${c >= 0 ? '+' : ''}${n1(c)}% sobre ${esc(P.ant)})`}${UI.tp === 'mes' && metaDe(mA) ? `, ${n1(Ra.length / metaDe(mA) * 100)}% da meta` : ''}.`);
  if (kind === 'geral' && UI.tp === 'mes') eq.data.forEach((e) => { const m = metaEq(mA, e); const n = Ra.filter((r) => r.equipe_id === e.id).length; if (m && n < m) resp.push(`${esc(e.nome)} está em ${n1(n / m * 100)}% da meta: faltam ${m - n} contas.`); });
  { const L = Object.fromEntries(linhas.map((x) => [x[0], x])); const mt = L['Meta atingida'], ft = L['Faturamento'];
    const esp = UI.tp === 'mes' && metaDe(mA) ? Math.round(metaDe(mA) * fr) : null; if (mt && ft && esp && Ra.length < esp && ft[2] != null && ft[6] && ft[2] < ft[6]) resp.push(`Meta e faturamento abaixo: ${Ra.length} de ${esp} contas esperadas${P.parcial ? ' até hoje' : ''} e faturamento ${n1(Math.abs(pct(ft[2], ft[6])))}% abaixo da média dos 2 períodos anteriores.`); }
  const cadAtual = cadM(Ra); if (cadAtual != null) resp.push(`Cadência média de ${n1(cadAtual)} dias${cadM(Rb) != null ? ` (era ${n1(cadM(Rb))})` : ''}${cadAtual > alerta ? ': o follow-up está longo' : ''}.`);
  const cadAlta = pts.filter((p) => !AF.has(p.a.id) && p.cad != null && p.cad > alerta);
  if (kind !== 'ag') {
    if (Q.esf.length) resp.push(`${Q.esf.length} agente${Q.esf.length > 1 ? 's' : ''} com técnica a partir de ${tH} e menos de ${fC}: investigar leads, follow-up e fechamento.`);
    const so = pts.filter((p) => p.clS === 'soma'); if (so.length) resp.push(`Closer somando volume: ${nomes(so)} fecharam mais que a média dos 2 períodos anteriores com 70% ou mais das contas com closer.`);
    if (Q.at.length) resp.push(`${Q.at.length} agente${Q.at.length > 1 ? 's' : ''} com técnica e resultado abaixo: prioridade de treino.`);
    if (rotina.length) resp.push(`${rotina.length} agente${rotina.length > 1 ? 's' : ''} com pouca atividade registrada ou poucas tentativas por contato.`);
    if (Q.ref.length) resp.push(`Referências (técnica e resultado): ${nomes(Q.ref)}.`);
  } else { const p = pts[0]; if (p) resp.push(`Leitura: <b>${leit(p)}</b>; técnica ${p.hab == null ? 'sem avaliação suficiente' : n1(p.hab)} (meio da operação ${tH}), ${p.contas} conta${p.contas === 1 ? '' : 's'}${p.cl != null ? `, ${Math.round(p.cl)}% com closer` : ''}${p.tent != null ? `, ${n1(p.tent)} tentativas por contato (operação ${n1(medT)})` : ''}.`); }
  if (gaps.length) resp.push(`Gap principal: <b>${esc(gaps[0].k.nome.toLowerCase())}</b> (nota média ${n1(gaps[0].m)}).`);
  // ações agrupadas por equipe: "trabalhar X com fulano, beltrano" + responsável do time
  const headDe = (eid) => ld.data.find((l) => l.equipe_id === eid)?.nome || 'Head';
  const eqsAlvo = eq.data.filter((e) => ags.some((a) => a.equipe_id === e.id));
  const porTime = (lst) => eqsAlvo.map((e) => [e, lst.filter((p) => (p.a || p).equipe_id === e.id)]).filter((x) => x[1].length);
  const ee = (l) => { const n = l.map((p) => esc((p.a || p).nome)); return n.length > 1 ? n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1] : n[0] || ''; };
  const com = (l) => kind === 'ag' ? '' : ` com ${ee(l)}`;
  const media0 = (v) => v.length ? v.reduce((p, q) => p + q, 0) / v.length : null;
  const metaTxt = (e) => { if (UI.tp !== 'mes') return ''; const m = metaEq(mA, e); if (!m) return ''; const mp = Math.round(m * fr), n = Ra.filter((r) => r.equipe_id === e.id).length; const ate = P.parcial ? ' até hoje' : ''; return n < mp ? `${n} de ${mp} contas esperadas${ate} (faltam ${mp - n})` : `${n} contas, acima das ${mp} esperadas${ate}`; };
  const G = new Map(), alertaNov = []; const add = (gid, t, p, topo) => { if (!G.has(gid)) G.set(gid, []); const k = `${gid}|${(t.match(/<b>(.*?)<\/b>/) || [])[1] || t.slice(0, 60)}`.replace(/<[^>]+>/g, ''); G.get(gid)[topo ? 'unshift' : 'push']([t, p, k]); };
  // novatos (admissão há menos de 90 dias): prioridade em produto em benefício → negociação → fechamento, uma por vez;
  // crenças (PNL) e as demais avançadas ficam só para os antigos
  let NOV = new Set(); try { const { data } = await sb.rpc('agentes_novatos'); NOV = new Set((data || []).map((x) => (typeof x === 'string' ? x : Object.values(x)[0]))); } catch { /* sem acesso */ }
  const PRI = ['BENEF', 'NEGOCIA', 'FECHAMENTO'].map((w) => hab.find((k) => N(k.nome).includes(w))).filter(Boolean);
  eqsAlvo.forEach((e) => {
    const ae = ags.filter((a) => a.equipe_id === e.id);
    const nov = ae.filter((a) => NOV.has(a.id)), ant = ae.filter((a) => !NOV.has(a.id));
    const lin = new Map(); const L0 = (k) => { if (!lin.has(k)) lin.set(k, { nov: [], ant: [], baixa: [], rep: [] }); return lin.get(k); };
    // novatos: segue a ordem da lista; a primeira com nota baixa vem antes; sem nota, só as prioritárias (benefício, negociação, fechamento); crenças fora
    const ordem = hab.filter((k) => !N(k.nome).includes('CRENC'));
    nov.forEach((a) => { const k = ordem.find((k) => { const v = NT.get(a.id).get(k.id); return v != null ? v < REGRA.dev : PRI.includes(k); }); if (k) { L0(k).nov.push(a); if (NT.get(a.id).get(k.id) != null) L0(k).baixa.push(a); } });
    // antigos: as 2 habilidades mais fracas do time
    hab.map((k) => { const va = ant.map((a) => [a, NT.get(a.id).get(k.id)]).filter((x) => x[1] != null); return { k, m: media0(va.map((x) => x[1])), quem: va.filter((x) => x[1] < REGRA.dev).sort((a, b) => a[1] - b[1]).map((x) => x[0]) }; })
      .filter((x) => x.m != null && x.quem.length).sort((a, b) => b.quem.length - a.quem.length || a.m - b.m).slice(0, 2).forEach((x) => L0(x.k).ant.push(...x.quem));
    // pontos que se repetem nos feedbacks (crenças fora para novatos)
    repet.filter(([a, k]) => ae.includes(a) && !(NOV.has(a.id) && N(k.nome).includes('CRENC'))).forEach(([a, k, n]) => L0(k).rep.push([a, n]));
    hab.filter((k) => lin.has(k)).forEach((k) => { const x = lin.get(k), l0 = [...x.baixa, ...x.nov.filter((a) => !x.baixa.includes(a)), ...x.ant], l = [...l0, ...x.rep.map(([a]) => a).filter((a) => !l0.includes(a))], f = indPior(k, l), nm0 = /^trabalhar /i.test(k.nome) ? k.nome : 'Trabalhar ' + k.nome.toLowerCase();
      if (x.baixa.length) alertaNov.push([e, k, x.baixa]);
      add(e.id, `${x.baixa.length ? '<span class="tag co">prioridade</span> ' : ''}<b>${esc(nm0.charAt(0).toUpperCase() + nm0.slice(1))}</b>${com(l)}${x.nov.length && kind !== 'ag' ? ` <span class="mut">(novato${x.nov.length > 1 ? 's' : ''}${x.ant.length ? ': ' + ee(x.nov) : ''}${x.baixa.length ? ', nota baixa' : ''})</span>` : ''}${f ? ` <span class="mut">· foco: ${esc(f.toLowerCase())}</span>` : ''}<div class="pq">Por quê: ${[x.baixa.length || x.ant.length ? `nota abaixo de ${n1(REGRA.dev)} (${[...x.baixa, ...x.ant].map((a) => `${esc(a.nome)} ${n1(NT.get(a.id).get(k.id))}`).join(', ')})` : '', x.nov.some((a) => !x.baixa.includes(a)) ? `é a próxima habilidade prioritária do novato (benefício → negociação → fechamento)` : '', x.rep.length ? `aparece de novo nos feedbacks (${x.rep.map(([a, n]) => `${esc(a.nome)} ${n}x`).join(', ')})` : ''].filter(Boolean).join('; ')}.</div>`, '2 semanas', x.baixa.length > 0); });
  });
  porTime(Q.esf.filter((p) => !NOV.has(p.a.id))).forEach(([e, l]) => add(e.id, `<b>Investigar o que trava a conversão</b>${com(l)} <span class="mut">(STO escuta ligações de fechamento e revisa leads e follow-up; o head aplica)</span><div class="pq">Por quê: técnica a partir de ${tH}, mas menos de ${fC} (${l.map((p) => `${esc(p.a.nome)} técnica ${n1(p.hab)} · ${p.contas} conta${p.contas === 1 ? '' : 's'}${pcl(p)}`).join('; ')}).</div>`, 'esta semana'));
  porTime(pts.filter((p) => p.clS === 'mal')).forEach(([e, l]) => add(e.id, `<b>Rever o uso do closer</b>${com(l)} <span class="mut">(em que momento o closer entra e o que o agente faz antes)</span><div class="pq">Por quê: 70% ou mais das contas com closer e menos de ${fC}: o auxílio não está virando volume (${l.map((p) => `${esc(p.a.nome)} ${Math.round(p.cl)}% · ${p.contas} conta${p.contas === 1 ? '' : 's'}`).join('; ')}).</div>`, 'esta semana'));
  porTime(pts.filter((p) => p.clS === 'dep' && !NOV.has(p.a.id))).forEach(([e, l]) => add(e.id, `<b>Desenvolver autonomia no fechamento</b>${com(l)}<div class="pq">Por quê: 70% ou mais das contas com closer, sem aumento de volume sobre a média dos 2 períodos anteriores (${l.map((p) => `${esc(p.a.nome)} ${Math.round(p.cl)}% · ${p.contas} contas, média ${n1(p.base)}`).join('; ')}).</div>`, '2 semanas'));
  porTime(rotina).forEach(([e, l]) => add(e.id, `<b>Acompanhar a rotina diária</b>${com(l)} <span class="mut">(atividade no discador e no WhatsApp, insistência nos leads)</span><div class="pq">Por quê: ${l.map((p) => `${esc(p.a.nome)}: ${motRot(p)}`).join('; ')}.</div>`, 'diário, 2 semanas'));
  porTime(cadAlta).forEach(([e, l]) => add(e.id, `<b>Revisar o follow-up</b>${com(l)} <span class="mut">(clientes em aberto e próximos contatos)</span><div class="pq">Por quê: cadência acima de ${alerta} dias, o cliente esfria entre um contato e outro (${l.map((p) => `${esc(p.a.nome)} ${n1(p.cad)} dias`).join('; ')}).</div>`, 'esta semana'));
  // ocorrências já são advertidas na hora: não entram nos próximos passos
  if (kind !== 'ag') {
    // ligações modelo: quem é referência em habilidades (média a partir de 4), não quem só tem produtividade e resultado
    const refHab = ags.map((a) => { const v = [...NT.get(a.id).values()].filter((x) => x != null); return { a, n: v.length, m: media0(v) }; }).filter((x) => x.n >= 3 && x.m >= REGRA.cons).sort((a, b) => b.m - a.m).slice(0, 3);
    if (refHab.length) add('sto', `<b>Selecionar ligações modelo</b> de ${ee(refHab)} para o treino dos heads<div class="pq">Por quê: são referência em habilidades (média ${refHab.map((x) => `${esc(x.a.nome)} ${n1(x.m)}`).join('; ')}).</div>`, 'próxima semana');
    // maiores resultados: investigar o que fazem (e o quanto é técnica do agente ou ajuda do closer)
    const topR = pts.filter((p) => p.contas > 0).sort((a, b) => b.contas - a.contas).slice(0, 3);
    if (topR.length) add('sto', `<b>Investigar as ligações de quem mais fecha</b>: ${ee(topR)} <span class="mut">(o que fazem diferente; quanto é técnica do agente e quanto é auxílio do closer)</span><div class="pq">Por quê: maiores resultados do período (${topR.map((p) => `${esc(p.a.nome)} ${p.contas} contas`).join('; ')}).</div>`, 'próxima semana');
  }
  alertaNov.forEach(([e, k, l]) => resp.push(`<b>Alerta novatos ${esc(e.nome)}</b>: ${ee(l)} com nota baixa em ${esc(k.nome.toLowerCase())}, prioridade a desenvolver.`));
  if (kind !== 'ag' && perfil !== 'closer') { try { (await lidStats()).filter((s) => (kind === 'geral' || s.l.equipe_id === id) && (s.venc || s.pend)).forEach((s) => add(s.l.equipe_id || 'sto', `<b>Aplicar ${s.venc + s.pend} feedback${s.venc + s.pend > 1 ? 's' : ''} já preparado${s.venc + s.pend > 1 ? 's' : ''}</b>${s.venc ? ` <span class="mut">(${s.venc} vencido${s.venc > 1 ? 's' : ''})</span>` : ''}`, '48h')); } catch { /* sem acesso */ } }

  const escOpts = `<option value="geral" ${UI.esc === 'geral' ? 'selected' : ''}>Geral</option><optgroup label="Equipes">${eq.data.filter((e) => !meuEq || e.id === meuEq).map((e) => `<option value="eq:${e.id}" ${UI.esc === 'eq:' + e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</optgroup>${perfil === 'lider' ? '' : `<optgroup label="Agentes">${todosAg.filter((a) => !meuEq || a.equipe_id === meuEq).map((a) => `<option value="ag:${a.id}" ${UI.esc === 'ag:' + a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</optgroup>`}`;
  const detalhe = kind === 'ag' ? '' : `<div class="card mb"><h2>Agentes no período</h2><div class="scroll"><table class="t"><thead><tr><th>Agente</th><th class="n">Contas</th><th class="n">Δ contas</th><th class="n">Com closer</th><th class="n">Técnica</th><th class="n">Cadência</th><th class="n" title="Discagens por contato real">Tentativas/contato</th><th>Leitura</th></tr></thead><tbody>${pts.slice().sort((a, b) => b.contas - a.contas || (b.hab ?? -1) - (a.hab ?? -1)).map((p) => { const q = leit(p); return `<tr><td>${esc(p.a.nome)}${NOV.has(p.a.id) ? ' <span class="tag">novato</span>' : ''}</td><td class="n">${p.contas}</td><td class="n">${dtag(pct(p.contas, p.prev))}</td><td class="n">${p.cl == null ? '—' : Math.round(p.cl) + '%'}</td><td class="n">${p.hab == null ? '—' : n1(p.hab)}</td><td class="n">${p.cad == null ? '—' : n1(p.cad)}${p.cad > alerta ? ' <span class="tag co">!</span>' : ''}</td><td class="n">${p.tent == null ? '—' : n1(p.tent)}${rotina.includes(p) ? ' <span class="tag co">!</span>' : ''}</td><td><span class="tag ${q === 'Referência' ? 'dk' : q === 'Técnica sem resultado' || q === 'Atenção' ? 'co' : ''}">${q}</span></td></tr>`; }).join('')}</tbody></table></div><p class="sm mut" style="margin-top:8px">Ordem: mais contas primeiro. Técnica: média das habilidades avaliadas. Tentativas/contato: discagens por contato real (o WhatsApp não entra).</p></div>`;
  return `<div class="top"><div><h1>Relatórios</h1><div class="sub">${esc(P.titulo)} · ${esc(alvo || '')}</div></div><div class="ctrls"><div class="seg" id="srel">${[['sem', 'Semanal'], ['mes', 'Mensal']].map(([k, n]) => `<button data-v="${k}" class="${UI.tp === k ? 'on' : ''}">${n}</button>`).join('')}</div><input type="date" id="relref" value="${UI.ref}" aria-label="Data de referência"><select id="relesc" aria-label="Escopo">${escOpts}</select><button class="btn s" id="relprint">Imprimir / PDF</button></div></div>
  <div class="card mb rel"><h2>O que os números respondem</h2><ul class="resp">${resp.map((r) => `<li>${r}</li>`).join('')}</ul></div>
  <div class="relgrid mb"><div class="card"><h2>Comparação com ${esc(P.ant)}</h2>${P.parcial ? '<p class="sm mut" style="margin-top:0">O período atual ainda não fechou: a comparação usa o mesmo trecho do período anterior.</p>' : ''}${tab}</div><div class="card"><h2>Gaps de habilidade</h2>${gapT}${repT}${efT}${Object.keys(ocCat).length ? `<h3 style="margin-top:14px">Ocorrências no período</h3><dl class="lines lw">${Object.entries(ocCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}</div></div>
  ${quad ? `<div class="card mb"><h2>Técnica × resultado</h2>${quad}</div>` : ''}
  ${detalhe}
  <div class="card"><h2>O que precisa ser feito</h2>${(() => {
    const ult = (k) => (ra.data || []).filter((x) => x.chave === k).sort((a, b) => (a.feito_em < b.feito_em ? 1 : -1))[0];
    const recente = (x) => x && (Date.now() - new Date(x.feito_em)) / 864e5 < 14;
    const pode = (gid) => perfil === 'admin' || (perfil === 'lider' && gid === meuEq);
    const feitas = [];
    const blocos = [...G].map(([gid, it]) => { const e = EQ(gid);
      const vis = it.filter(([, , k]) => { const u = ult(k); if (recente(u)) { feitas.push([gid, k, u]); return false; } return true; });
      if (!vis.length) return '';
      const mais = vis.length - 5;
      return `<div class="acg"><div class="acgh"><b>${e ? esc(e.nome) : 'STO'}${e && metaTxt(e) ? ` <span class="mut" style="font-weight:400">· ${metaTxt(e)}</span>` : ''}</b><span>Responsável: ${e ? esc(headDe(gid)) : 'STO'}</span></div><ul>${vis.slice(0, 5).map(([t, p, k]) => { const u = ult(k), volta = u ? `<span class="tag co">voltou: feito em ${fdy(String(u.feito_em).slice(0, 10))}, o motivo continua</span> ` : ''; const ck = pode(gid) ? `<button class="btn s acok" data-acao="${esc(k)}" data-eq="${gid === 'sto' ? '' : esc(gid)}" title="Marcar como feita">✓ Feito</button>` : ''; const tt = volta + t; return `<li>${tt.includes('<div class="pq">') ? tt.replace('<div class="pq">', `<span class="acp">${esc(p)}</span>${ck}<div class="pq">`) : `${tt}<span class="acp">${esc(p)}</span>${ck}`}</li>`; }).join('')}</ul>${mais > 0 ? `<p class="sm mut" style="margin:6px 0 0">+ ${mais} ${mais > 1 ? 'ações menos prioritárias' : 'ação menos prioritária'}: aparece${mais > 1 ? 'm' : ''} quando as de cima forem feitas.</p>` : ''}</div>`; }).join('');
    const ft = feitas.length ? `<details class="mt" style="margin-top:10px"><summary class="sm mut">${feitas.length} ${feitas.length > 1 ? 'ações feitas' : 'ação feita'} nos últimos 14 dias</summary><ul class="sm" style="margin:8px 0 0;padding-left:18px">${feitas.map(([gid, k, u]) => `<li>${esc(EQ(gid)?.nome || 'STO')} · ${esc(k.split('|').slice(1).join('|'))} <span class="mut">· ${fdy(String(u.feito_em).slice(0, 10))}</span>${pode(gid) || perfil === 'admin' ? ` <button class="btn s acdes" data-id="${u.id}">Desfazer</button>` : ''}</li>`).join('')}</ul></details>` : '';
    return (blocos ? `<div class="acgs">${blocos}</div>` : '<p class="sm mut">Nenhuma prioridade identificada com os dados do período.</p>') + ft; })()}<p class="sm mut" style="margin-top:10px">Head treina, aplica o feedback e acompanha. STO escuta, prepara o feedback e acompanha.</p></div>`;
}

export function acoesRelatorios(e, ctx, render) {
  if (ctx.rota !== 'relatorios') return;
  const t = e.target;
  if (e.type === 'change') { if (t.id === 'relref' && t.value) { UI.ref = t.value; return render(); } if (t.id === 'relesc') { UI.esc = t.value; return render(); } return; }
  const b = t.closest('button'); if (!b) return;
  if (b.closest('#srel') && b.dataset.v) { UI.tp = b.dataset.v; return render(); }
  if (b.id === 'relprint') window.print();
  if (b.classList.contains('acok')) { b.disabled = true; sb.from('relatorio_acoes').insert({ chave: b.dataset.acao, equipe_id: b.dataset.eq || null, por: ctx.perfil.id, feito_em: new Date().toISOString() }).then(({ error }) => { if (error) { b.disabled = false; return toast(error.message); } toast('Ação marcada como feita.'); render(); }); }
  if (b.classList.contains('acdes')) { sb.from('relatorio_acoes').delete().eq('id', b.dataset.id).then(({ error }) => { if (error) return toast(error.message); render(); }); }
}
