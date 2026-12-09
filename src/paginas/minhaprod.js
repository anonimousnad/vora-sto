/* Agente: "Minha produtividade" — tempo falado, discagens, atendidas e contatos por dia, semana ou mês,
   comparando com o período anterior. Só os dados do próprio agente (RLS). */
import { sb } from '../sb.js';
import { esc, hm, fdy, MES, today, dow, lembrar } from '../ui.js';

const UI = lembrar('minhaprod', { vis: 'semana', ref: null }, ['vis', 'ref']);
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const nf = (v) => Math.round(v).toLocaleString('pt-BR');
const iso = (d) => d.toLocaleDateString('sv');
const add = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const segDe = (s) => add(s, -((dow(s) + 6) % 7));

function periodo(vis, ref) {
  if (vis === 'dia') { let ant = add(ref, -1); if (dow(ant) === 0) ant = add(ant, -1); return { ini: ref, fim: ref, aIni: ant, aFim: ant, rot: `${SEM[dow(ref)]}, ${fdy(ref)}`, ant: 'o dia anterior' }; }
  if (vis === 'semana') { const s = segDe(ref); return { ini: s, fim: add(s, 6), aIni: add(s, -7), aFim: add(s, -1), rot: `semana de ${fdy(s).slice(0, 5)} a ${fdy(add(s, 5)).slice(0, 5)}`, ant: 'a semana anterior' }; }
  const [y, m] = ref.split('-').map(Number), ini = `${ref.slice(0, 7)}-01`, fim = iso(new Date(y, m, 0)), aI = iso(new Date(y, m - 2, 1)), aF = iso(new Date(y, m - 1, 0));
  return { ini, fim, aIni: aI, aFim: aF, rot: `${MES[m - 1]} de ${y}`, ant: 'o mês anterior' };
}
function mover(vis, ref, n) {
  if (vis === 'dia') { let d = add(ref, n); if (dow(d) === 0) d = add(d, n); return d; }
  if (vis === 'semana') return add(ref, 7 * n);
  const [y, m] = ref.split('-').map(Number); return iso(new Date(y, m - 1 + n, 1));
}
const soma = (L) => ({ t: L.reduce((s, x) => s + (x.tempo || 0), 0), d: L.reduce((s, x) => s + (x.discagens || 0), 0), a: L.reduce((s, x) => s + (x.atendidas || 0), 0), c: L.reduce((s, x) => s + (x.contatos || 0), 0), n: L.filter((x) => x.tempo || x.discagens).length });

export async function paginaMinhaProd(ctx) {
  const ag = ctx.perfil.agente_id; if (!ag) return '<div class="card"><div class="empty">Sua conta ainda não está ligada a um agente. Fale com o STO.</div></div>';
  const hoje = today(); UI.ref ||= hoje; if (UI.ref > hoje) UI.ref = hoje;
  const P = periodo(UI.vis, UI.ref);
  const [pd, cf] = await Promise.all([
    sb.from('produtividade_dia').select('data, tempo, contatos, atendidas, discagens, horas').eq('agente_id', ag).gte('data', P.aIni).lte('data', P.fim).order('data'),
    sb.from('configuracoes').select('chave, valor').in('chave', ['faixa_baixa_min', 'faixa_alta_min']),
  ]);
  if (pd.error) return `<div class="card">Não foi possível carregar: ${esc(pd.error.message)}</div>`;
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, +x.valor])), baixa = (cfg.faixa_baixa_min ?? 90) * 60, alta = (cfg.faixa_alta_min ?? 180) * 60;
  const faixa = (s) => (s == null ? null : s < baixa ? ['Baixa', 'co'] : s >= alta ? ['Alta', 'ok'] : ['Intermediária', 'yl']);
  const L = (pd.data || []).filter((x) => x.data >= P.ini && x.data <= P.fim), A = (pd.data || []).filter((x) => x.data >= P.aIni && x.data <= P.aFim);
  const S = soma(L), SA = soma(A), dia = UI.vis === 'dia';
  // no período, compara pela média por dia trabalhado; no dia, pelo valor do dia
  const med = (x, s) => (dia ? x : s.n ? x / s.n : 0);
  const var_ = (a, b) => { if (!b) return ''; const p = Math.round((a - b) / b * 100); return p > 0 ? `<span class="evu">↗ ${p}%</span>` : p < 0 ? `<span class="evd">↘ ${-p}%</span>` : '<span class="mut">=</span>'; };
  const tx = (a, d) => (d ? Math.round(a / d * 100) : 0);
  const fx = faixa(S.n ? med(S.t, S) : null);
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  const vs = `vs ${P.ant}`;
  const kpis = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">
    ${kpi(dia ? 'Tempo falado' : 'Tempo falado por dia', hm(med(S.t, S)), `${fx ? `faixa ${fx[0].toLowerCase()}` : 'sem atividade'}${!dia && S.n ? ` · total ${hm(S.t)}` : ''} ${var_(med(S.t, S), med(SA.t, SA))}`, 'hl')}
    ${kpi(dia ? 'Discagens' : 'Discagens por dia', nf(med(S.d, S)), `${!dia && S.n ? `total ${nf(S.d)} ` : ''}${var_(med(S.d, S), med(SA.d, SA))}`)}
    ${kpi('Atendidas', nf(dia ? S.a : med(S.a, S)) + (dia ? '' : '<small> /dia</small>'), `${tx(S.a, S.d)}% das discagens ${var_(tx(S.a, S.d), tx(SA.a, SA.d))}`)}
    ${kpi('Contatos', nf(dia ? S.c : med(S.c, S)) + (dia ? '' : '<small> /dia</small>'), `números diferentes ${var_(med(S.c, S), med(SA.c, SA))}`)}
    ${dia ? kpi('Tempo por atendida', S.a ? hm(S.t / S.a) : '—', 'média de cada conversa') : kpi('Dias com atividade', S.n, `em ${UI.vis === 'semana' ? 'seg a sáb' : 'dias do mês'}`)}</div>`;

  // gráfico: no dia, discagens por hora; na semana e no mês, tempo falado por dia (cor da faixa)
  let barras = [], titulo = '', unid = (v) => v;
  if (dia) {
    const h = L[0]?.horas || []; titulo = 'Discagens por hora';
    barras = Array.from({ length: 14 }, (_, i) => ({ rot: `${8 + i}h`, v: +h[i] || 0, tip: `${8 + i}h: ${+h[i] || 0} discage${(+h[i] || 0) === 1 ? 'm' : 'ns'}`, cls: 'bm' }));
  } else {
    titulo = 'Tempo falado por dia'; unid = hm;
    for (let d = P.ini; d <= P.fim; d = add(d, 1)) {
      if (dow(d) === 0) continue; if (d > hoje) break;
      const x = L.find((y) => y.data === d), f = faixa(x?.tempo ?? null);
      barras.push({ rot: UI.vis === 'semana' ? SEM[dow(d)] : String(+d.slice(8)), v: x?.tempo || 0, cls: f ? { Baixa: 'bx', Alta: 'al', Intermediária: 'bi' }[f[0]] : 'bv',
        tip: x ? `${fdy(d)}: ${hm(x.tempo)} falado · ${nf(x.discagens)} discagens · ${nf(x.atendidas)} atendidas · ${nf(x.contatos)} contatos` : `${fdy(d)}: sem atividade` });
    }
  }
  const W = 640, H = 190, pl = dia ? 34 : 44, pr = dia ? 0 : 62, pb = 22, pt = 14, mx = Math.max(1, ...barras.map((b) => b.v)) * 1.12;
  const bw = (W - pl - pr) / Math.max(barras.length, 1), y = (v) => pt + (H - pt - pb) * (1 - v / mx), bar = Math.min(30, bw * .62);
  const linhaFx = dia ? '' : [[baixa, 'faixa baixa'], [alta, 'faixa alta']].filter(([v]) => v < mx).map(([v, r]) => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="mt"/><text x="${W - pr + 6}" y="${y(v) + 4}" class="gt">${r}</text>`).join('');
  const passos = [0, mx / 3, mx * 2 / 3].map((v) => (dia ? Math.round(v) : Math.round(v / 1800) * 1800));
  const svg = barras.length ? `<svg class="evg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}">
    ${[...new Set(passos)].map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${pl - 6}" y="${y(v) + 4}" class="gt" text-anchor="end">${dia ? v : hm(v)}</text>`).join('')}
    ${linhaFx}
    ${barras.map((b, i) => { const x = pl + bw * i + (bw - bar) / 2; return `<g data-tip="${esc(b.tip)}"><rect x="${pl + bw * i}" y="${pt}" width="${bw}" height="${H - pt - pb}" fill="transparent"/><rect x="${x}" y="${y(b.v)}" width="${bar}" height="${Math.max(0, H - pb - y(b.v))}" class="${b.cls}" rx="3"/><text x="${x + bar / 2}" y="${H - 6}" class="gt" text-anchor="middle">${b.rot}</text></g>`; }).join('')}
  </svg>` : '<div class="empty">Sem dados neste período.</div>';
  const leg = dia ? '' : '<div class="evl sm"><span><i class="al"></i>alta</span><span><i class="bi"></i>intermediária</span><span><i class="bx"></i>baixa</span><span><i class="mt"></i>limites das faixas</span></div>';
  const tabela = !dia && L.length ? `<div class="card"><h2>Dia a dia</h2><div class="scroll"><table class="t"><thead><tr><th>Dia</th><th class="n">Tempo falado</th><th class="n">Discagens</th><th class="n">Atendidas</th><th class="n">Contatos</th><th>Faixa</th></tr></thead><tbody>
    ${[...L].reverse().map((x) => { const f = faixa(x.tempo); return `<tr><td>${SEM[dow(x.data)]}, ${fdy(x.data).slice(0, 5)}</td><td class="n">${hm(x.tempo)}</td><td class="n">${nf(x.discagens)}</td><td class="n">${nf(x.atendidas)}</td><td class="n">${nf(x.contatos)}</td><td>${f ? `<span class="tag ${f[1]}">${f[0]}</span>` : ''}</td></tr>`; }).join('')}</tbody></table></div></div>` : '';
  const prox = mover(UI.vis, UI.ref, 1) <= hoje || (UI.vis !== 'dia' && periodo(UI.vis, mover(UI.vis, UI.ref, 1)).ini <= hoje);
  return `<div class="top"><div><h1>Minha produtividade</h1><div class="sub">Seu tempo falado, discagens e atendimentos. Comparação com ${P.ant}.</div></div>
    <div class="ctrls"><div class="segm">${[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']].map(([k, n]) => `<button data-mpv="${k}" class="${UI.vis === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="segm"><button data-mpn="-1" aria-label="Período anterior">‹</button><span class="mprot">${esc(P.rot)}</span><button data-mpn="1" aria-label="Próximo período" ${prox ? '' : 'disabled'}>›</button></div>
      ${UI.ref.slice(0, 10) !== hoje && periodo(UI.vis, hoje).ini !== P.ini ? '<button class="btn s" data-mpn="0">Hoje</button>' : ''}</div></div>
    ${kpis}<div class="card mb"><div class="row" style="gap:8px"><h2 style="margin:0">${titulo}</h2></div>${leg}${svg}</div>${tabela}`;
}

export function acoesMinhaProd(e, ctx, render) {
  if (ctx.rota !== 'minhaprod' || e.type !== 'click') return;
  const v = e.target.closest('[data-mpv]'); if (v) { UI.vis = v.dataset.mpv; return render(); }
  const n = e.target.closest('[data-mpn]'); if (n && !n.disabled) { const k = +n.dataset.mpn; UI.ref = k === 0 ? today() : mover(UI.vis, UI.ref || today(), k); if (UI.ref > today()) UI.ref = today(); return render(); }
}
