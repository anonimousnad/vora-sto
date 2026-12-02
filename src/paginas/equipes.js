/* Equipes: agentes de cada equipe com os principais números do mês; clique abre a ficha do agente */
import { sb } from '../sb.js';
import { esc, hm, n1, ini, today, MES } from '../ui.js';
import { FA } from './agente.js';

async function todas(q) { const out = []; let de = 0; for (;;) { const { data, error } = await q().range(de, de + 999); if (error) throw error; out.push(...data); if (data.length < 1000) return out; de += 1000; } }

export async function paginaEquipes(ctx) {
  const perfil = ctx.perfil.perfil;
  const mes = today().slice(0, 7);
  let eq, ag, ld, cf, pd, rc, fb, hb, av;
  try {
    [eq, ag, ld, cf, fb, hb, av] = await Promise.all([
      sb.from('equipes').select('*').eq('ativo', true).order('ordem'),
      sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, ativo, ordem').eq('ativo', true).order('ordem'),
      sb.from('liderancas').select('*'),
      sb.from('configuracoes').select('*'),
      sb.from('feedbacks').select('agente_id, status, prazo, aplicado_em'),
      sb.from('habilidades').select('id'),
      sb.from('avaliacoes_habilidade').select('agente_id, habilidade_id, nota, origem, data, criado_em').order('data').order('criado_em'),
    ]);
    pd = await todas(() => sb.from('produtividade_dia').select('agente_id, tempo').gte('data', mes + '-01'));
    rc = await todas(() => sb.from('resultados_contas').select('agente_id, cadencia, faturamento').eq('mes', mes + '-01'));
  } catch (e) { return `<div class="card">Não foi possível carregar as equipes: ${esc(e.message)}</div>`; }
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, x.valor]));
  const alerta = +(cfg.alerta_cadencia_dias ?? 7), refI = +(cfg.meta_individual ?? 7);
  const baixa = +(cfg.faixa_baixa_min ?? 90) * 60;
  const meuEq = perfil === 'lider' ? ld.data.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : perfil === 'closer' ? ctx.escopo : null;
  const nota = (agId) => { const v = (hb.data || []).map((h) => { const l = (av.data || []).filter((x) => x.agente_id === agId && x.habilidade_id === h.id); const aj = l.filter((x) => x.origem === 'ajuste').pop(), rb = l.filter((x) => x.origem === 'rubrica').pop(); return aj ? +aj.nota : rb ? +rb.nota : null; }).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const linha = (a) => {
    const p = pd.filter((x) => x.agente_id === a.id); const tm = p.length ? p.reduce((s, x) => s + x.tempo, 0) / p.length : null;
    const r = rc.filter((x) => x.agente_id === a.id); const c = r.filter((x) => x.cadencia != null); const cad = c.length ? c.reduce((s, x) => s + x.cadencia, 0) / c.length : null;
    const f = (fb.data || []).filter((x) => x.agente_id === a.id && x.status === 'pendente'); const venc = f.filter((x) => x.prazo && new Date(x.prazo) < new Date()).length;
    const nt = nota(a.id);
    return `<tr class="click" data-ficha="${a.id}"><td><div class="who"><span class="av">${esc(ini(a.nome))}</span><div><b>${esc(a.nome)}</b></div></div></td>
    <td class="n">${r.length}${r.length >= refI ? '' : ` <span class="sm mut">/ ${refI}</span>`}</td><td class="n">R$ ${Math.round(r.reduce((s, x) => s + (+x.faturamento || 0), 0)).toLocaleString('pt-BR')}</td>
    <td class="n">${tm == null ? '—' : hm(tm)}${tm != null && tm < baixa ? ' <span class="tag co">baixa</span>' : ''}</td>
    <td class="n">${cad == null ? '—' : n1(cad) + ' d'}${cad > alerta ? ' <span class="tag co">!</span>' : ''}</td>
    <td class="n">${f.length ? `${f.length}${venc ? ` <span class="tag co">${venc} vencido</span>` : ''}` : '—'}</td>
    <td class="n">${nt == null ? '—' : n1(nt)}</td></tr>`;
  };
  const head = '<thead><tr><th>Agente</th><th class="n">Contas</th><th class="n">Faturamento</th><th class="n">Tempo médio/dia</th><th class="n">Cadência</th><th class="n">Feedbacks pendentes</th><th class="n">Nota média hab.</th></tr></thead>';
  const blocos = eq.data.filter((e) => !meuEq || e.id === meuEq).map((e) => {
    const l = ld.data.find((x) => x.equipe_id === e.id); const ags = ag.data.filter((a) => a.papel === 'agente' && a.equipe_id === e.id);
    return `<div class="card mb"><div class="row mb"><h2 style="margin:0">${esc(e.nome)}</h2><span class="sm mut">${l ? 'liderança ' + esc(l.nome) + ' · ' : ''}${ags.length} agentes</span></div><div class="scroll"><table class="t stack">${head}<tbody>${ags.map(linha).join('') || '<tr><td colspan="7" class="sr">Nenhum agente.</td></tr>'}</tbody></table></div></div>`;
  }).join('');
  const cls = ag.data.filter((a) => a.papel === 'closer' && (!meuEq || !a.escopo_equipe_id || a.escopo_equipe_id === meuEq));
  return `<div class="top"><div><h1>Equipes</h1><div class="sub">${MES[+mes.slice(5) - 1]} de ${mes.slice(0, 4)} · clique no agente para abrir a ficha</div></div></div>${blocos}
  ${cls.length && perfil !== 'closer' ? `<div class="card"><h2>Closers</h2><div class="chips">${cls.map((a) => `<span class="chip">${esc(a.nome)}</span>`).join('')}</div></div>` : ''}`;
}

export function acoesEquipes(e, ctx) {
  if (ctx.rota !== 'equipes' || e.type !== 'click') return;
  const tr = e.target.closest('[data-ficha]'); if (!tr) return;
  FA.id = tr.dataset.ficha; FA.mes = null; location.hash = 'agente';
}
