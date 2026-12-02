/* Ficha do agente: produtividade, resultados, feedbacks, ocorrências e habilidades em uma tela */
import { sb } from '../sb.js';
import { esc, hm, fdy, nf, n1, ini, today, MES } from '../ui.js';
import { interp, ESTAGIOS, abrirAvaliacao } from './habilidades.js';

export const FA = { id: null, mes: null };

export async function paginaAgente(ctx) {
  const perfil = ctx.perfil.perfil;
  const [eq, ag, ld, cf] = await Promise.all([
    sb.from('equipes').select('*').order('ordem'),
    sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, rotulo, ativo, ordem, agente_ramais(ramal, desde, ate)').order('ordem'),
    sb.from('liderancas').select('*'),
    sb.from('configuracoes').select('*'),
  ]);
  if (ag.error) return `<div class="card">${esc(ag.error.message)}</div>`;
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, x.valor]));
  const meuEq = perfil === 'lider' ? ld.data.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : perfil === 'closer' ? ctx.escopo : null;
  const vis = (a) => !meuEq || (a.equipe_id || a.escopo_equipe_id) === meuEq;
  const lista = ag.data.filter((a) => a.papel === 'agente' && vis(a) && (a.ativo || a.id === FA.id));
  const a = lista.find((x) => x.id === FA.id) || lista[0];
  if (!a) return '<div class="card"><div class="empty">Nenhum agente no seu escopo.</div></div>';
  FA.id = a.id;
  const mes = FA.mes || today().slice(0, 7);
  const [y, m] = mes.split('-').map(Number); const fim = `${mes}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  const ant = (() => { const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const [pd, mk, rc, rcAnt, fb, oc, hb, av, er] = await Promise.all([
    sb.from('produtividade_dia').select('*').eq('agente_id', a.id).gte('data', `${mes}-01`).lte('data', fim).order('data'),
    sb.from('marcacoes_dia').select('*').eq('agente_id', a.id).gte('data', `${mes}-01`).lte('data', fim),
    sb.from('resultados_contas').select('*').eq('agente_id', a.id).eq('mes', `${mes}-01`),
    sb.from('resultados_contas').select('id').eq('agente_id', a.id).eq('mes', `${ant}-01`),
    sb.from('feedbacks').select('*').eq('agente_id', a.id).order('criado_em', { ascending: false }),
    perfil === 'closer' ? Promise.resolve({ data: [] }) : sb.from('ocorrencias').select('*').eq('agente_id', a.id).order('data_auditoria', { ascending: false }),
    sb.from('habilidades').select('*').order('ordem'),
    sb.from('avaliacoes_habilidade').select('*').eq('agente_id', a.id).order('data').order('criado_em'),
    sb.from('erros_catalogo').select('id, curto, gravidade'),
  ]);
  const P = pd.data || [];
  const t = P.reduce((s, x) => ({ t: s.t + x.tempo, c: s.c + x.contatos, a: s.a + x.atendidas, d: s.d + x.discagens }), { t: 0, c: 0, a: 0, d: 0 });
  const R = rc.data || [];
  const contas = R.length, valor = R.reduce((s, r) => s + (+r.faturamento || 0), 0);
  const cad = R.filter((r) => r.cadencia != null); const cadM = cad.length ? cad.reduce((s, r) => s + r.cadencia, 0) / cad.length : null;
  const alerta = +(cfg.alerta_cadencia_dias ?? 7), metaI = +(cfg.meta_individual ?? 7);
  const eqN = eq.data?.find((e) => e.id === a.equipe_id)?.nome || '';
  const lid = ld.data.find((l) => l.equipe_id === a.equipe_id);
  const stF = (f) => f.status === 'aplicado' ? 'Aplicado' : f.status === 'cancelado' ? 'Cancelado' : f.prazo && new Date(f.prazo) < new Date() ? 'Vencido' : 'Pendente';
  const hab = (hb.data || []).map((h) => ({ ...h, ind: h.criterios || [] }));
  const ER = (id) => (er.data || []).find((e) => e.id === id);
  const meses = [...Array(6)].map((_, i) => { const d = new Date(+today().slice(0, 4), +today().slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  return `<div style="margin-bottom:14px"><button class="btn s" id="fvoltar">‹ Voltar</button></div><div class="top"><div><h1>Ficha do agente</h1><div class="sub">${MES[m - 1]} de ${y}</div></div><div class="ctrls"><select id="fasel" aria-label="Agente">${lista.map((x) => `<option value="${x.id}" ${x.id === a.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select><select id="fames" aria-label="Mês">${meses.map((x) => `<option value="${x}" ${x === mes ? 'selected' : ''}>${MES[+x.slice(5) - 1]} de ${x.slice(0, 4)}</option>`).join('')}</select></div></div>
  <div class="card mb"><div class="row"><span class="av" style="width:48px;height:48px">${esc(ini(a.nome))}</span><div><h2 style="margin:0">${esc(a.nome)}${a.ativo ? '' : ' <span class="tag co">Inativo</span>'}</h2><div class="sm mut">${esc(eqN)}${lid ? ' · liderança ' + esc(lid.nome) : ''} · ramais ${esc((a.agente_ramais || []).filter((r) => !r.ate).map((r) => r.ramal).join(', ') || '—')}</div></div></div></div>
  <div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">
   <div class="kpi"><div class="l">Contas no mês</div><div class="v">${contas}</div><div class="n">referência ${metaI} · mês anterior ${(rcAnt.data || []).length}</div></div>
   <div class="kpi"><div class="l">Faturamento</div><div class="v">R$ ${Math.round(valor).toLocaleString('pt-BR')}</div></div>
   <div class="kpi"><div class="l">Cadência média</div><div class="v">${cadM == null ? '—' : n1(cadM) + ' dias'}</div><div class="n">${cadM != null && cadM > alerta ? '<span class="tag co">atenção ao follow-up</span>' : 'do 1º contato ao fechamento'}</div></div>
   <div class="kpi"><div class="l">Tempo falado médio</div><div class="v">${P.length ? hm(t.t / P.length) : '—'}</div><div class="n">${P.length} dia${P.length !== 1 ? 's' : ''} com atividade</div></div>
   <div class="kpi"><div class="l">Contatos reais</div><div class="v">${nf(t.c)}</div><div class="n">${nf(t.d)} discagens</div></div></div>
  <div class="grid g2 mb"><div class="card"><h2>Produtividade do mês</h2><div class="scroll" style="max-height:340px"><table class="t"><thead><tr><th>Dia</th><th class="n">Tempo</th><th class="n">Contatos</th><th class="n">Atendidas</th><th class="n">Discagens</th></tr></thead><tbody>${P.map((x) => `<tr><td>${fdy(x.data)}</td><td class="n">${hm(x.tempo)}</td><td class="n">${x.contatos}</td><td class="n">${x.atendidas}</td><td class="n">${x.discagens}</td></tr>`).join('') || '<tr><td colspan="5" class="sr">Sem registros no mês.</td></tr>'}${(mk.data || []).map((x) => `<tr><td>${fdy(x.data)}</td><td colspan="4" class="sr">${esc(x.status)}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><h2>Habilidades</h2><div class="list">${hab.map((k) => { const r = interp(av.data || [], a.id, k); const est = r.aj ? r.aj.estagio : r.est; return `<div class="li"><div class="tx"><b class="sm">${esc(k.nome)}</b><div class="sm mut">${est ? ESTAGIOS[est] + ' · nota ' + n1(r.aj ? +r.aj.nota : r.m) : 'Não avaliada'}</div></div><div class="ac"><button class="btn s" data-skf="${k.id}">${perfil === 'admin' ? 'Avaliar ou ajustar' : 'Ver avaliações'}</button></div></div>`; }).join('')}</div><a class="btn s" href="#habilidades" data-hab="${a.id}" style="margin-top:10px">Abrir esteira</a></div></div>
  <div class="grid g2"><div class="card"><h2>Feedbacks</h2>${(fb.data || []).length ? `<div class="list">${fb.data.map((f) => `<div class="li"><div class="tx"><div class="row"><b class="sm">${esc(f.conteudo?.tipo || f.titulo)}</b><span class="tag ${stF(f) === 'Vencido' ? 'co' : stF(f) === 'Pendente' ? 'ln' : stF(f) === 'Aplicado' ? 'ok' : ''}">${stF(f)}</span></div><div class="sm">${esc(f.conteudo?.ideia || '')}</div><div class="sm mut">${fdy(f.criado_em.slice(0, 10))}</div></div></div>`).join('')}</div>` : '<p class="sm mut">Nenhum feedback registrado.</p>'}</div>
  ${perfil === 'closer' ? '' : `<div class="card"><h2>Ocorrências</h2>${(oc.data || []).length ? `<div class="list">${oc.data.map((o) => `<div class="li"><div class="tx"><div class="row"><b class="sm">${esc(ER(o.erro_id)?.curto || 'Erro')}</b><span class="tag">${esc(ER(o.erro_id)?.gravidade || '')}</span></div><div class="sm mut">${fdy(o.data_auditoria)} · ${esc(o.providencia || 'a decidir')}${o.aplicada_em ? ' · aplicada' : ''}</div></div></div>`).join('')}</div>` : '<p class="sm mut">Nenhuma ocorrência.</p>'}</div>`}</div>`;
}

export function acoesAgente(e, ctx, render) {
  const t = e.target;
  const fa = t.closest('[data-fa]'); if (e.type === 'click' && fa) { FA.id = fa.dataset.fa; FA.mes = null; return; }
  if (ctx.rota !== 'agente') return;
  const skf = e.type === 'click' && t.closest('[data-skf]'); if (skf) { abrirAvaliacao(ctx, render, FA.id, skf.dataset.skf); return; }
  if (e.type === 'click' && t.closest('#fvoltar')) { if (history.length > 1) history.back(); else location.hash = 'equipes'; return; }
  if (e.type === 'change') { if (t.id === 'fasel') { FA.id = t.value; render(); } if (t.id === 'fames') { FA.mes = t.value; render(); } }
}
