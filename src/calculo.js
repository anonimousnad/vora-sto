/* Cálculo salarial do mês para todos (STO, heads, closers e agentes), usado no Financeiro e na folha.
   Líquido = faturamento − desconto. Head: fixo + % do líquido da equipe. Closer: fixo + % por meta batida sobre o líquido
   do escopo. Agente: fixo + % do faturamento bruto das próprias contas. STO: fixo + % do líquido de todas as equipes.
   Promoções: as validadas entram no total; as que ainda estão em validação aparecem à parte (parcial), sem somar. */
import { tituloPromo } from './titulo.js';
import { sb } from './sb.js';

export const PENDENTES = ['andamento', 'carencia', 'validacao', 'revisao'];

/* comissões adicionais fixas que valem no mês para o alvo (agentes, heads ou closers) da equipe */
export function vigentes(regras, mes, alvo, equipe) {
  const m = `${mes}-01`;
  return (regras || []).filter((r) => r.alvo === alvo && String(r.inicio) <= m && (!r.fim || String(r.fim) >= m) && (!r.equipes || !equipe || r.equipes.includes(equipe)));
}
export function comissoesExtras(regras, n, fat) {
  return regras.map((r) => {
    const v = r.tipo === 'percentual' ? Math.round((fat || 0) * (+r.parametros.pct || 0)) / 100
      : Math.floor((n || 0) / Math.max(1, +r.parametros.a_cada || 1)) * (+r.parametros.valor || 0);
    const como = r.tipo === 'percentual' ? `${String(r.parametros.pct).replace('.', ',')}% do valor das contas` : `R$ ${(+r.parametros.valor).toLocaleString('pt-BR')} a cada ${r.parametros.a_cada} contas`;
    return { id: r.id, nome: r.nome, como, valor: v };
  }).filter((x) => x.valor > 0);
}
/* comissão do closer num mês.
   contas: linhas do mês (agente_id, auxiliar_id, equipe_id, faturamento) · metaEq(id): meta de contas da equipe na planilha
   equipes: ids das equipes ativas (closer geral usa a meta somada) · cfg: closer_pct_base / closer_pct_meta_equipe
   Regra do closer: faturamento pelos auxílios; meta por agente (cada agente escolhido chega a N contas com ele como auxílio);
   sem agentes escolhidos, a meta é a da equipe (ou a somada, se geral). % próprios do closer valem sobre os padrões. */
export function comissaoCloser(a, contas, metaEq, equipes, cfg, nomeAg = () => '') {
  const noEscopo = (r) => !a.escopo_equipe_id || r.equipe_id === a.escopo_equipe_id;
  const fat = contas.filter(a.fat_auxilios ? (r) => r.auxiliar_id === a.id : noEscopo).reduce((s, r) => s + (+r.faturamento || 0), 0);
  const pB = a.pct_base != null ? +a.pct_base : cfg.closer_pct_base ?? 2, pM = a.pct_meta != null ? +a.pct_meta : cfg.closer_pct_meta_equipe ?? 3;
  let bateu = false, metaTxt, falta = null, porAgente = null, n, meta = null;
  if (a.meta_agentes?.length) {
    const por = +a.meta_por_agente || 0;
    porAgente = a.meta_agentes.map((id) => ({ id, nome: nomeAg(id), n: contas.filter((r) => r.auxiliar_id === a.id && r.agente_id === id).length }));
    n = porAgente.reduce((s, x) => s + x.n, 0);
    bateu = por > 0 && porAgente.every((x) => x.n >= por);
    metaTxt = por ? `${por} contas por agente da meta` : 'meta por agente não definida';
    falta = por ? porAgente.filter((x) => x.n < por).map((x) => ({ ...x, faltam: por - x.n })) : null;
    meta = por || null;
  } else {
    n = contas.filter(noEscopo).length;
    meta = a.escopo_equipe_id ? metaEq(a.escopo_equipe_id) : (() => { const v = equipes.map(metaEq).filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) : null; })();
    bateu = meta != null && n >= meta;
    metaTxt = meta == null ? 'sem meta da equipe na planilha' : `${meta} contas ${a.escopo_equipe_id ? 'da equipe' : 'das equipes somadas'}`;
  }
  return { fat, n, meta, bateu, p: bateu ? pM : pB, pB, pM, metaTxt, falta, porAgente };
}

/* plano de comissão dos agentes: % da maior faixa de contas alcançada sobre todo o faturamento bruto + GOALs cumulativos */
export function planoAgente(regra, n, liq) {
  const fx = Array.isArray(regra?.faixas) && regra.faixas.length ? [...regra.faixas].sort((a, b) => a.min - b.min) : null;
  if (!fx) { const p = regra?.comissao_pct != null ? +regra.comissao_pct : null; return { pct: p ?? 0, comissao: p != null ? liq * p / 100 : 0, goals: [], goalTot: 0, faixas: null, goalsTodos: [], atual: null, proxF: null, proxG: null }; }
  const gs = [...(regra.goals || [])].sort((a, b) => a.contas - b.contas);
  const atual = fx.filter((f) => n >= f.min).pop() || fx[0], ganhos = gs.filter((g) => n >= g.contas);
  return { pct: +atual.pct, comissao: liq * atual.pct / 100, goals: ganhos, goalTot: ganhos.reduce((s, g) => s + +g.valor, 0), faixas: fx, goalsTodos: gs, atual,
    proxF: fx.find((f) => f.min > n) || null, proxG: gs.find((g) => g.contas > n) || null };
}
export const rotuloFaixa = (fx, f) => { const i = fx.indexOf(f), prox = fx[i + 1]; return prox ? `${f.min} a ${prox.min - 1} contas` : `${f.min} contas ou mais`; };

const pct = (v) => (+v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + '%';
const r0 = (v) => 'R$ ' + Math.round(+v).toLocaleString('pt-BR');

async function todas(q) { let out = []; for (let i = 0; ; i += 1000) { const { data, error } = await q().range(i, i + 999); if (error) throw error; out = out.concat(data || []); if (!data || data.length < 1000) break; } return out; }

/* opcoes: { sto: bool, closers: bool } — quem não pode ver salário do STO/closers simplesmente não recebe essas linhas */
export async function calcularMes(mes, opcoes = {}) {
  const ini = `${mes}-01`;
  const [eq, ld, ag, cf, rl, rc, rg, mc, st, pf, pr, pg, cr] = await Promise.all([
    sb.from('equipes').select('id, nome, ordem').eq('ativo', true).order('ordem'),
    sb.from('liderancas').select('id, nome, equipe_id').eq('ativo', true),
    sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, rotulo, ativo, meta_agentes, fat_auxilios, meta_por_agente, pct_base, pct_meta').in('papel', ['agente', 'closer']).order('nome'),
    sb.from('configuracoes').select('*').in('chave', ['head_comissao_pct', 'head_comissao_meta_pct', 'head_desconto_liquido_pct', 'closer_pct_base', 'closer_pct_meta_equipe']),
    sb.from('remuneracao_lideranca').select('*'),
    opcoes.closers ? sb.from('remuneracao_closer').select('*') : Promise.resolve({ data: [] }),
    sb.from('remuneracao_agente_regra').select('*').maybeSingle(),
    Promise.resolve({ data: [] }),
    opcoes.sto ? sb.from('remuneracao_conta').select('*') : Promise.resolve({ data: [] }),
    opcoes.contas ? sb.from('perfis').select('id, nome, perfil, lideranca_id, agente_id, ativo') : Promise.resolve({ data: [] }),
    sb.from('promo_registros').select('*, promocoes(nome, tipo, pagamento)').eq('mes_pagamento', ini),
    sb.from('promocoes').select('id, nome'),
    sb.from('comissoes_regras').select('*'),
  ]);
  // salário próprio de cada agente (Financeiro); sem ele, vale o salário padrão da regra dos agentes
  const { data: RA } = await sb.from('remuneracao_agente').select('agente_id, salario');
  // salário da ficha (Funcionários, cadastrado pelo suporte): vale quando não há salário definido no Financeiro
  const { data: FS } = await sb.from('funcionarios').select('agente_id, perfil_id, nome, avatar, salario, status').not('salario', 'is', null).neq('status', 'desligado');
  const Nk = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const { data: PFL } = await sb.from('perfis').select('id, lideranca_id').not('lideranca_id', 'is', null);
  const fichaAg = (id) => { const f = (FS || []).find((x) => x.agente_id === id); return f ? +f.salario : null; };
  // head: ficha ligada à conta do head, ou ficha cujo nome no sistema (ou nome) é o nome do head
  const fichaLid = (lid) => { const ps = (PFL || []).filter((x) => x.lideranca_id === lid).map((x) => x.id), nm = Nk((ld.data || []).find((l) => l.id === lid)?.nome);
    const f = (FS || []).find((x) => x.perfil_id && ps.includes(x.perfil_id)) || (FS || []).find((x) => !x.agente_id && nm && [Nk(x.avatar), Nk(x.nome)].includes(nm)); return f ? +f.salario : null; };
  // agente: salário próprio (Financeiro) → salário da ficha → salário padrão da regra dos agentes
  const salDe = (id) => { const r = (RA || []).find((x) => x.agente_id === id); return r?.salario != null ? +r.salario : fichaAg(id) ?? salA; };
  // banco ainda sem as colunas da regra do closer: busca o básico para a folha não perder agentes e closers
  if (ag.error) Object.assign(ag, await sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, rotulo, ativo').in('papel', ['agente', 'closer']).order('nome'));
  const fimMes = new Date(+mes.slice(0, 4), +mes.slice(5, 7), 0).toLocaleDateString('sv');
  // multas parceladas: entram no mês da ocorrência e nos seguintes (até 12 parcelas), por isso busca o último ano
  const iniParc = new Date(+mes.slice(0, 4), +mes.slice(5, 7) - 12, 1).toLocaleDateString('sv');
  let oc = await sb.from('ocorrencias').select('id, agente_id, data_auditoria, mes_desconto, desconto, parcelas, providencia, descricao, tipo, motivo, erros_catalogo(curto)').gt('desconto', 0).gte('data_auditoria', iniParc).lte('data_auditoria', fimMes);
  if (oc.error) oc = await sb.from('ocorrencias').select('id, agente_id, data_auditoria, desconto, providencia, descricao, tipo, motivo, erros_catalogo(curto)').gt('desconto', 0).gte('data_auditoria', ini).lte('data_auditoria', fimMes);
  // multas de atraso aprovadas pelo suporte (todas as pessoas que batem ponto), pelo mês do atraso
  const { data: PMU } = await sb.from('ponto_atrasos').select('id, perfil_id, dia, minutos, ordem, valor').eq('tipo', 'multa').eq('status', 'aprovada').gte('dia', ini).lte('dia', fimMes).then((r) => r, () => ({ data: [] }));
  // faltas não justificadas (regra do espelho do ponto): cada uma desconta o dia + o DSR = (salário ÷ 30) × 2
  const { data: FAL } = await sb.rpc('ponto_faltas', { p_ini: ini, p_fim: fimMes }).then((r) => r, () => ({ data: [] }));
  // promoção paga a mais neste mês que não foi descontada de outra promoção: sai do salário
  const { data: PMA } = await sb.rpc('pago_mais_aberto', { p_mes: ini }).then((r) => r, () => ({ data: [] }));
  const mesesEntre = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
  const parcelaDoMes = (o) => { const n = Math.max(1, +o.parcelas || 1), k = mesesEntre(o.mes_desconto || o.data_auditoria, ini);   // mes_desconto: multa descontada em outro mês if (k < 0 || k >= n) return null;
    const base = Math.floor((+o.desconto / n) * 100) / 100; return { k: k + 1, n, valor: k === n - 1 ? Math.round((+o.desconto - base * (n - 1)) * 100) / 100 : base }; };
  const { data: RRm } = await sb.from('resultados_resumo').select('chave, valor').eq('mes', ini).like('chave', 'meta_equipe:%');
  const contas = await todas(() => sb.from('resultados_contas').select('agente_id, auxiliar_id, equipe_id, faturamento').eq('mes', ini).order('id'));
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, +x.valor]));
  const desc = cfg.head_desconto_liquido_pct ?? 10, comH = cfg.head_comissao_pct ?? 12, comHM = cfg.head_comissao_meta_pct ?? 15;
  const liq = (v) => v * (1 - desc / 100);
  const regra = rg.data || {}; const salA = regra.salario != null ? +regra.salario : null, comA = regra.comissao_pct != null ? +regra.comissao_pct : null;
  const regraOk = salA != null || comA != null || (Array.isArray(regra.faixas) && regra.faixas.length > 0);
  const fatDe = (f) => contas.filter(f).reduce((s, r) => s + (+r.faturamento || 0), 0);
  const nDe = (f) => contas.filter(f).length;
  const eqN = (id) => (eq.data || []).find((e) => e.id === id)?.nome || '';
  const contaDe = (f) => (pf.data || []).find((p) => p.ativo && f(p))?.id || null;
  // closer: as promoções dele ficam gravadas pelo id de agente (ag:), as campanhas de closers também
  // só as promoções pagas no salário; as semanais (imparável, alto, pote, rei, diárias de closers) vão na folha semanal
  const promosDe = (benef) => (pr.data || []).filter((r) => (r.promocoes?.pagamento !== 'semanal' || r.no_salario) && (r.benef === benef || (benef.startsWith('clo:') && r.benef === 'ag:' + benef.slice(4))) && r.status !== 'recusada' && r.status !== 'cancelada')
    .map((r) => ({ id: r.id, nome: tituloPromo(r.promocoes?.nome, r.agente_id), tipo: r.promocoes?.tipo, valor: +r.valor, status: r.status, detalhe: r.detalhe }));
  const alvoDe = { 'lid:': 'heads', 'clo:': 'closers', 'ag:': 'agentes' };
  const comPromos = (x, benef) => {
    const alvo = alvoDe[benef.slice(0, benef.indexOf(':') + 1)];
    x.extras = [...(x.goalsPre || []), ...(alvo ? comissoesExtras(vigentes(cr.data, mes, alvo, x.equipe_id), x.contas, x.fat) : [])];
    x.comissao = (x.comissao || 0) + x.extras.reduce((s, e) => s + e.valor, 0);
    const ps = promosDe(benef); x.promos = ps;
    x.promoValidada = ps.filter((p) => p.status === 'validada').reduce((s, p) => s + p.valor, 0);
    x.promoParcial = ps.filter((p) => PENDENTES.includes(p.status)).reduce((s, p) => s + p.valor, 0);
    const ag = benef.startsWith('ag:') || benef.startsWith('clo:') ? benef.slice(benef.indexOf(':') + 1) : null;   // multas de agentes e closers
    x.descontos = ag ? (oc.data || []).filter((o) => o.agente_id === ag).map((o) => ({ o, p: parcelaDoMes(o) })).filter((y) => y.p).map(({ o, p }) => ({ id: o.id, data: o.data_auditoria, valor: p.valor, nome: ((o.tipo === 'administrativa' ? o.motivo : o.erros_catalogo?.curto) || o.providencia || 'Ocorrência') + (p.n > 1 ? ` (parcela ${p.k} de ${p.n})` : '') })) : [];
    if (x.perfil_id) for (const m of (PMU || []).filter((y) => y.perfil_id === x.perfil_id)) x.descontos.push({ id: 'atr:' + m.id, data: m.dia, valor: +m.valor || 0, nome: `Multa por atraso (${m.ordem}º no mês, ${m.minutos} min)` });
    const fdias = [...new Set((FAL || []).filter((f) => (x.perfil_id && f.perfil_id === x.perfil_id) || (ag && f.agente_id === ag)).map((f) => f.dia))].sort();
    if (fdias.length && +x.fixo > 0) { const dia = Math.round((+x.fixo / 30) * 100) / 100; for (const d of fdias) x.descontos.push({ id: 'fal:' + d, data: d, valor: Math.round(dia * 2 * 100) / 100, nome: `Falta não justificada em ${d.slice(8, 10)}/${d.slice(5, 7)} (dia + DSR)` }); }
    if (ag) for (const m of (PMA || []).filter((y) => y.agente_id === ag)) x.descontos.push({ id: 'pm:' + m.registro_id, data: m.data, valor: +m.saldo, nome: `${m.nome}: pago a mais em ${m.data.slice(8, 10)}/${m.data.slice(5, 7)} (não descontado em outra promoção)` });
    x.desconto = x.descontos.reduce((s, d) => s + d.valor, 0);
    x.total = (x.fixo || 0) + (x.comissao || 0) + x.promoValidada - x.desconto;
    return x;
  };
  const pessoas = [];

  if (opcoes.sto) {
    const fat = fatDe(() => true);
    for (const s of st.data || []) {
      const conta = (pf.data || []).find((p) => p.id === s.perfil_id);
      const c = liq(fat) * (+s.comissao_pct || 0) / 100;
      pessoas.push(comPromos({ pessoa: 'sto:' + s.perfil_id, perfil_id: s.perfil_id, nome: conta?.nome || 'STO', papel: 'STO', equipe_id: null, equipe: 'Todas as equipes',
        fixo: s.salario != null ? +s.salario : null, comissao: c, fat, contas: nDe(() => true), regraOk: true,
        explica: `fixo ${s.salario != null ? r0(s.salario) : 'a definir'} + ${pct(+s.comissao_pct || 0)} de ${r0(liq(fat))} líquido` }, 'sto:' + s.perfil_id));
    }
  }
  const Nn = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim().split(' ')[0];
  const metaEq = (id) => { const k = (RRm || []).find((r) => Nn(r.chave.slice(12)) === Nn(eqN(id))); return k ? +k.valor : null; };
  for (const l of ld.data || []) {
    const fat = fatDe((r) => r.equipe_id === l.equipe_id), sal = (rl.data || []).find((r) => r.lideranca_id === l.id)?.salario ?? fichaLid(l.id);
    const nEq = nDe((r) => r.equipe_id === l.equipe_id), mEq = metaEq(l.equipe_id), bateu = mEq != null && nEq >= mEq, pH = bateu ? comHM : comH;
    const c = liq(fat) * pH / 100;
    pessoas.push(comPromos({ pessoa: 'lid:' + l.id, perfil_id: contaDe((p) => p.perfil === 'lider' && p.lideranca_id === l.id), nome: l.nome, papel: 'Head', equipe_id: l.equipe_id, equipe: eqN(l.equipe_id),
      fixo: sal != null ? +sal : null, comissao: c, fat, contas: nDe((r) => r.equipe_id === l.equipe_id), regraOk: true,
      explica: `fixo ${sal != null ? r0(sal) : 'a definir'} + ${pct(pH)} (${bateu ? `meta batida: ${nEq} de ${mEq} contas` : mEq != null ? `meta não batida: ${nEq} de ${mEq} contas` : 'sem meta da equipe'}) de ${r0(liq(fat))} líquido da equipe` }, 'lid:' + l.id));
  }
  if (opcoes.closers) {
    for (const a of (ag.data || []).filter((x) => x.papel === 'closer' && x.ativo)) {
      const sal = (rc.data || []).find((r) => r.closer_id === a.id)?.salario ?? fichaAg(a.id);
      const K = comissaoCloser(a, contas, metaEq, (eq.data || []).map((e) => e.id), cfg, (id) => (ag.data || []).find((x) => x.id === id)?.nome || '');
      const fat = K.fat, n = K.n, p = K.p, nivel = `${K.bateu ? 'meta batida' : 'meta não batida'}: ${K.metaTxt}`;
      pessoas.push(comPromos({ pessoa: 'clo:' + a.id, perfil_id: contaDe((x) => x.perfil === 'closer' && x.agente_id === a.id), nome: a.nome, papel: 'Closer', equipe_id: a.escopo_equipe_id, equipe: a.escopo_equipe_id ? eqN(a.escopo_equipe_id) : (a.rotulo || 'Todas as equipes'),
        fixo: sal != null ? +sal : null, comissao: liq(fat) * p / 100, fat, contas: n, regraOk: true,
        explica: `fixo ${sal != null ? r0(sal) : 'a definir'} + ${pct(p)} (${nivel}) de ${r0(liq(fat))} líquido` }, 'clo:' + a.id));
    }
  }
  for (const a of (ag.data || []).filter((x) => x.papel === 'agente' && (x.ativo || contas.some((r) => r.agente_id === x.id)))) {
    const fat = fatDe((r) => r.agente_id === a.id), n = nDe((r) => r.agente_id === a.id);
    const PL = planoAgente(regra, n, fat), c = PL.comissao, sA = salDe(a.id), okA = regraOk || sA != null;   // agente: sobre o bruto, sem desconto
    const goalsPre = PL.goals.map((g) => ({ id: 'goal' + g.contas, nome: `GOAL ${g.contas} contas`, como: 'meta de contas do mês', valor: +g.valor }));
    pessoas.push(comPromos({ goalsPre, pessoa: 'ag:' + a.id, perfil_id: contaDe((p) => p.perfil === 'agente' && p.agente_id === a.id), nome: a.nome, papel: 'Agente', equipe_id: a.equipe_id, equipe: eqN(a.equipe_id), desligado: !a.ativo,
      fixo: okA ? sA : null, comissao: c, fat, contas: n, regraOk: okA,
      explica: okA ? `fixo ${sA != null ? r0(sA) : '—'}${PL.faixas || comA != null ? ` + ${pct(PL.pct)}${PL.atual ? ` (${n} conta${n === 1 ? '' : 's'})` : ''} de ${r0(fat)} de faturamento` : ''}` : 'regra salarial a definir' }, 'ag:' + a.id));
  }
  // equipe interna: fichas de Funcionários que não são agente, closer, head nem STO (financeiro, suporte, TI, diretoria…): salário inicial da ficha
  if (opcoes.internos) {
    const ini2 = ini, [fu, se, pf2] = await Promise.all([sb.from('funcionarios').select('id, nome, avatar, codigo, cargo, setor_id, salario, status, agente_id, perfil_id, admissao, desligamento'),
      sb.from('setores').select('id, nome'), sb.from('perfis').select('id, nome, avatar, perfil')]);
    const FORA = ['Agente', 'Closer', 'Head', 'STO'];
    for (const f of fu.data || []) {
      if (f.agente_id || FORA.includes(f.cargo)) continue;
      const conta = (pf2.data || []).find((p) => p.id === f.perfil_id);
      if (conta && ['admin', 'lider', 'agente', 'closer'].includes(conta.perfil)) continue;
      // ficha de head que ainda não está ligada à conta: o nome no sistema é o nome do head → já está na equipe dele
      if ((ld.data || []).some((l) => [Nk(f.avatar), Nk(f.nome)].includes(Nk(l.nome)))) continue;
      const ativo = f.status === 'ativo' || (f.status === 'desligado' && f.desligamento && f.desligamento >= ini2);
      if (!ativo || (f.admissao && f.admissao > fimMes)) continue;
      // nome real só em Funcionários: aqui vale o nome no sistema (avatar ou conta); sem nenhum, o código da ficha
      const nome = (f.avatar || '').trim() || conta?.avatar || conta?.nome || (f.codigo ? `${f.codigo} · sem nome no sistema` : 'Sem nome no sistema');
      pessoas.push(comPromos({ pessoa: 'fun:' + f.id, perfil_id: f.perfil_id || null, nome, papel: 'Equipe interna', equipe_id: null,
        equipe: f.cargo || (se.data || []).find((s) => s.id === f.setor_id)?.nome || 'Equipe interna', desligado: f.status === 'desligado',
        fixo: f.salario != null ? +f.salario : null, comissao: 0, fat: 0, contas: 0, regraOk: f.salario != null,
        explica: f.salario != null ? 'salário fixo da ficha' : 'salário a definir na ficha' }, 'fun:' + f.id));
    }
  }
  return { pessoas, equipes: eq.data || [], desc, comH, regraOk, fatTotal: fatDe(() => true) };
}
