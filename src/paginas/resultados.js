/* Resultados: desempenho geral e conversão de leads, com os dados reais da planilha */
import { rei as titRei } from '../titulo.js';
import { sb, tudo } from '../sb.js';
import { leadsPorAgente } from './leads.js';
import { $, esc, fd, fdy, MES, dow, addD, nf, n1, today, ic, lembrar } from '../ui.js';
import { cardDatasOuro } from '../datasouro.js';
import { reiRegra, reiMin, reiValor } from '../reiregra.js';

const UI = lembrar('resultados', { tab: 'des', mes: null, eq: '', ag: '', de: '', ate: '' }, ['tab', 'mes', 'eq', 'ag', 'de', 'ate']);
let D = null;   // dados carregados

const N = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const n2 = (n) => (n ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl = (v) => 'R$ ' + Math.round(v || 0).toLocaleString('pt-BR');
const pctv = (a, b) => (b ? ((a - b) / b) * 100 : null);
const dtag = (p) => p == null ? '' : `<span class="tag ${p >= 0 ? 'ok' : 'co'}">${p >= 0 ? '+' : ''}${n1(p)}%</span>`;
const mesIso = (d) => d.slice(0, 7);
const somaMes = (iso, k) => { const [y, m] = iso.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const POT = [['Baixo', '#E3D9CC'], ['Médio', '#8B88A0'], ['Alto', '#FF5A3C'], ['Altíssimo', '#2A2A35']];
const CORES = ['#2A2A35', '#5F5C67', '#FF5A3C', '#8B88A0', '#E3D9CC', '#B8B2A6', '#D9886F'];

async function todas(q) { const out = []; let de = 0; for (;;) { const { data, error } = await q().range(de, de + 999); if (error) throw error; out.push(...data); if (data.length < 1000) return out; de += 1000; } }

/* média bimestral: contas dos 2 meses anteriores ÷ 2; com só 1 mês na planilha, usa esse mês e avisa */
function bimDe(ant, tem) { const ok = [0, 1].filter((i) => tem[i]); return { bim: ok.length ? ok.reduce((s, i) => s + ant[i], 0) / ok.length : null, bimN: ok.length }; }
const bimTxt = (x) => (x.bim == null ? '<span class="mut">sem meses anteriores</span>' : n1(x.bim) + (x.bimN === 1 ? ' <span class="sm mut">(só 1 mês)</span>' : ''));

async function carregar(mes) {
  const ini = somaMes(mes, -2) + '-01', fim = somaMes(mes, 1) + '-01';
  const [eq, ag, cf, rc, rr, cp, ld] = await Promise.all([
    sb.from('equipes').select('*').eq('ativo', true).order('ordem'),
    sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, rotulo, ativo, ordem, agente_nomes(nome)').order('ordem'),
    sb.from('configuracoes').select('*'),
    todas(() => sb.from('resultados_contas').select('*').gte('mes', ini).lt('mes', fim).order('id')),
    sb.from('resultados_resumo').select('*').eq('mes', mes + '-01'),
    tudo(() => sb.from('closers_produtividade').select('*').gte('data', mes + '-01').lt('data', fim).order('data').order('closer_id')),
    tudo(() => sb.from('leads_dia').select('data, agente_id, qtd').gte('data', mes + '-01').lt('data', somaMes(mes, 1) + '-01').order('data').order('agente_id')),
  ]);
  const LI = leadsPorAgente(ld.data, mes);
  for (const r of [eq, ag, cf, rr, cp]) if (r.error) throw r.error;
  const cfg = Object.fromEntries(cf.data.map((x) => [x.chave, x.valor]));
  const agentes = ag.data.map((a) => ({ ...a, nomesN: [N(a.nome), ...(a.agente_nomes || []).map((x) => N(x.nome))] }));
  const res = Object.fromEntries(rr.data.map((x) => [x.chave, x.valor]));
  return { equipes: eq.data, agentes, cfg, rows: rc, res, cp: cp.data, LI, LD: ld.data || [] };
}

async function mesesDisponiveis() {
  const { data } = await sb.from('resultados_resumo').select('mes').order('mes', { ascending: false }).limit(500);
  return [...new Set((data || []).map((x) => mesIso(x.mes)))];
}

/* ---------------- gráficos (da prévia) ---------------- */
const gauge = (p, label) => { const a = Math.PI * (1 - Math.min(p, 100) / 100), x = 100 + 80 * Math.cos(a), y = 100 - 80 * Math.sin(a); return `<svg viewBox="0 0 200 118" style="width:100%;max-width:280px;display:block;margin:0 auto" role="img" aria-label="${label} ${n1(p)}%"><path d="M20 100A80 80 0 0 1 180 100" fill="none" stroke="var(--sf2)" stroke-width="18"/>${p > 0 ? `<path d="M20 100A80 80 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="#FF5A3C" stroke-width="18"/>` : ''}<text x="100" y="66" text-anchor="middle" font-size="11.5" fill="var(--mut)">${label}</text><text x="100" y="104" text-anchor="middle" font-size="27" font-weight="600" font-family="Sora,sans-serif" fill="var(--ink)">${n2(p)}%</text><text x="20" y="116" text-anchor="middle" font-size="10" fill="var(--mut)">0%</text><text x="180" y="116" text-anchor="middle" font-size="10" fill="var(--mut)">100%</text></svg>`; };
const donut = (parts, centro, sub) => {
  parts = parts.filter((p) => p[1] > 0); if (!parts.length) return '<div class="empty">Sem dados.</div>';
  let a0 = -Math.PI / 2; const R = 70, r = 44, tot = parts.reduce((s, p) => s + p[1], 0);
  const seg = parts.map(([n, v, c], k) => { const a1 = a0 + 2 * Math.PI * v / tot, lg = a1 - a0 > Math.PI ? 1 : 0; const P = (rad, a) => `${(90 + rad * Math.cos(a)).toFixed(2)} ${(90 + rad * Math.sin(a)).toFixed(2)}`; const d = `M${P(R, a0)}A${R} ${R} 0 ${lg} 1 ${P(R, a1 - 0.0001)}L${P(r, a1 - 0.0001)}A${r} ${r} 0 ${lg} 0 ${P(r, a0)}Z`; a0 = a1; return `<path d="${d}" fill="${c}" stroke="var(--sf)" stroke-width="1.5" data-dn="${k}" data-v="${nf(v)}" data-p="${n1(v / tot * 100)}%" data-n="${esc(n)}"></path>`; }).join('');
  return `<div class="dn"><svg viewBox="0 0 180 180" role="img" aria-label="${esc(sub)}">${seg}<text class="dnc" data-o="${centro}" x="90" y="88" text-anchor="middle" font-size="20" font-weight="600" font-family="Sora,sans-serif" fill="var(--ink)">${centro}</text><text class="dns" data-o="${esc(sub)}" x="90" y="106" text-anchor="middle" font-size="11" fill="var(--mut)">${esc(sub)}</text></svg><div class="dl">${parts.map(([n, v, c], k) => `<div data-dn="${k}"><i style="background:${c}"></i><span>${esc(n)}</span><b>${n1(v / tot * 100)}%</b></div>`).join('')}</div></div>`;
};
const metaBars = (eqs) => { const S2 = Math.max(100, ...eqs.map((e) => e.metaP)); return `<div class="mb2">${eqs.map((e) => { const p = Math.round(e.metaP); const base = Math.min(p, 100) / S2 * 100, ex = Math.max(0, p - 100) / S2 * 100; return `<div class="mrow" data-tip="${esc(e.nome)}: ${nf(e.contas)} de ${nf(e.meta)} contas${e.contas < e.meta ? ` · faltam ${nf(e.meta - e.contas)}` : ''}"><span>${esc(e.nome)}</span><div class="mtr" role="img" aria-label="${p}% da meta"><span class="mt" style="width:${100 / S2 * 100}%"></span><span class="mf ${ex ? '' : 'full'}" style="width:${base}%"></span>${ex ? `<span class="me" style="left:${base}%;width:${ex}%"></span>` : ''}</div><span class="v"><b>${p}%</b><small>${p >= 100 ? `+${p - 100} p.p. acima` : `faltam ${100 - p} p.p.`}</small></span></div>`; }).join('')}</div><div class="legend"><span><i style="background:var(--gr)"></i>Até a meta</span><span><i style="background:var(--ok)"></i>Acima da meta</span><span><i style="background:var(--sf2)"></i>Meta</span></div>`; };

let SERIE = [];
export function desenharPotencial() {
  const s = $('#fpot'); if (!s) return; const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.innerHTML = ''; s.appendChild(svg); const Dd = SERIE;
  const draw = () => {
    const W = s.clientWidth, H = s.clientHeight; if (W < 80 || H < 80 || Dd.length < 2) return; const ml = 28, mr = 8, mt = 10, mb = 26, top = Math.max(4, ...Dd.map((x) => x.v.reduce((a, b) => a + b, 0))); const X = (i) => ml + (W - ml - mr) * i / (Dd.length - 1), Y = (v) => mt + (H - mt - mb) * (1 - v / top);
    let g = ''; const passoY = top > 12 ? Math.ceil(top / 6) : 1; for (let t = 0; t <= top; t += passoY) g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--ln)"/><text x="${ml - 6}" y="${Y(t) + 4}" text-anchor="end" font-size="11" fill="var(--mut)">${t}</text>`;
    const acc = Dd.map(() => 0);
    POT.forEach(([n, c], k) => { const lo = acc.slice(); Dd.forEach((x, i) => (acc[i] += x.v[k])); const up = Dd.map((x, i) => `${X(i).toFixed(1)},${Y(acc[i]).toFixed(1)}`), dn = Dd.map((x, i) => `${X(i).toFixed(1)},${Y(lo[i]).toFixed(1)}`).reverse(); g += `<polygon points="${up.concat(dn).join(' ')}" fill="${c}" opacity=".9"><title>${n}</title></polygon>`; });
    const step = W < 520 ? 4 : 2; Dd.forEach((x, i) => { if (i % step === 0) g += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--mut)">${fd(x.d)}</text>`; });
    g += `<line class="pgl" x1="0" x2="0" y1="${mt}" y2="${H - mb}" stroke="var(--ink)" stroke-dasharray="3 3" opacity="0"/>${Dd.map((x, i) => `<g class="pgp" data-i="${i}" opacity="0">${POT.map((_, k) => { const ac = x.v.slice(0, k + 1).reduce((a, b) => a + b, 0); return x.v[k] ? `<circle cx="${X(i)}" cy="${Y(ac)}" r="3.5" fill="${POT[k][1]}" stroke="var(--sf)" stroke-width="1.5"/>` : ''; }).join('')}</g>`).join('')}`;
    g += `<rect x="${ml}" y="${mt}" width="${W - ml - mr}" height="${H - mt - mb}" fill="transparent" class="pga"/>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = g;
    // passar o mouse: linha no dia mais próximo e caixinha com as contas de cada potencial
    let tip = s.querySelector('.pgt'); if (!tip) { tip = document.createElement('div'); tip.className = 'pgt'; s.appendChild(tip); }
    const area = svg.querySelector('.pga'), lin = svg.querySelector('.pgl');
    const mostrar = (ev) => {
      const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * (W / r.width);
      const i = Math.max(0, Math.min(Dd.length - 1, Math.round((px - ml) / ((W - ml - mr) / (Dd.length - 1))))), x = Dd[i];
      lin.setAttribute('x1', X(i)); lin.setAttribute('x2', X(i)); lin.setAttribute('opacity', '.35');
      svg.querySelectorAll('.pgp').forEach((g2) => g2.setAttribute('opacity', +g2.dataset.i === i ? '1' : '0'));
      const tot = x.v.reduce((a, b) => a + b, 0);
      tip.innerHTML = `<b>${fd(x.d)}</b> · ${tot} conta${tot === 1 ? '' : 's'}${POT.map(([n, c], k) => x.v[k] ? `<div><i style="background:${c}"></i>${esc(n)}<b>${x.v[k]}</b></div>` : '').reverse().join('')}`;
      tip.style.display = 'block';
      const left = X(i) * (r.width / W); tip.style.left = Math.min(Math.max(left + 12, 0), r.width - tip.offsetWidth) + 'px'; if (left + 12 + tip.offsetWidth > r.width) tip.style.left = Math.max(0, left - tip.offsetWidth - 12) + 'px';
    };
    area.addEventListener('mousemove', mostrar);
    area.addEventListener('mouseleave', () => { tip.style.display = 'none'; lin.setAttribute('opacity', '0'); svg.querySelectorAll('.pgp').forEach((g2) => g2.setAttribute('opacity', '0')); });
  };
  draw(); new ResizeObserver(draw).observe(s);
}

/* ---------------- cálculos ---------------- */
function calcular(mes, per = null) {
  const { equipes, agentes, cfg, rows, res, cp } = D;
  const EQ = (id) => equipes.find((e) => e.id === id);
  // período (conversão de leads): só as contas e os leads entre as duas datas
  const noPer = (d) => !per || (d && d >= per.de && d <= per.ate);
  const doMes = rows.filter((r) => mesIso(r.mes) === mes && noPer(r.data));
  const LI = per ? (D.LD.length ? (() => { const m = {}; for (const x of D.LD) if (noPer(String(x.data).slice(0, 10))) m[x.agente_id] = (m[x.agente_id] || 0) + x.qtd; return m; })() : null) : D.LI;
  const fE = UI.eq;
  const R = doMes.filter((r) => !fE || r.equipe_id === fE);
  const alerta = +(cfg.alerta_cadencia_dias ?? 7);
  const conv = (rs) => rs.filter((r) => ['SERMA', 'MASTER'].includes(N(r.origem))).length;
  const metaEq = (e) => { const k = Object.keys(res).find((k) => k.startsWith('meta_equipe:') && N(k.slice(12)).split(' ')[0] === N(e.nome).split(' ')[0]); return k ? +res[k] : null; };
  // leads: o que foi importado do Master no mês; sem importação, vale a coluna da planilha
  const leadsDe = (a) => (LI ? LI[a.id] || 0 : a.nomesN.reduce((s, n) => s + (+res['leads:' + n] || 0), 0));
  const metaAg = (a) => { for (const n of a.nomesN) if (res['meta_agente:' + n] != null) return +res['meta_agente:' + n]; return +(cfg.meta_individual ?? 7); };

  // dias trabalhados: dias úteis até hoje + sábados com contas
  const [y, m] = mes.split('-').map(Number); const ult = new Date(y, m, 0).getDate(); const hoje = today();
  const comConta = new Set(doMes.map((r) => r.data));
  let dias = 0; for (let d = 1; d <= ult; d++) { const iso = `${mes}-${String(d).padStart(2, '0')}`; if (iso > hoje) break; const w = dow(iso); if (w >= 1 && w <= 5) dias++; else if (w === 6 && comConta.has(iso)) dias++; }

  const eqs = equipes.filter((e) => !fE || e.id === fE).map((e) => {
    const rs = doMes.filter((r) => r.equipe_id === e.id); const meta = metaEq(e);
    const ant = [1, 2].map((k) => rows.filter((r) => mesIso(r.mes) === somaMes(mes, -k) && r.equipe_id === e.id).length);
    const temAnt = [1, 2].map((k) => rows.some((r) => mesIso(r.mes) === somaMes(mes, -k)));
    return { ...e, contas: rs.length, valor: rs.reduce((s, r) => s + (+r.faturamento || 0), 0), meta, metaP: meta ? rs.length / meta * 100 : 0,
      ...bimDe(ant, temAnt) };
  });
  // empresa: todas as equipes juntas (mesma régua da tabela)
  const antE = [1, 2].map((k) => rows.filter((r) => mesIso(r.mes) === somaMes(mes, -k) && (!fE || r.equipe_id === fE)).length);
  const empresa = { contas: eqs.reduce((s, e) => s + e.contas, 0), valor: eqs.reduce((s, e) => s + e.valor, 0), ...bimDe(antE, [1, 2].map((k) => rows.some((r) => mesIso(r.mes) === somaMes(mes, -k)))) };
  const metaTot = eqs.reduce((s, e) => s + (e.meta || 0), 0) || (+res.meta_geral || 0);
  const porAg = agentes.filter((a) => a.papel === 'agente').map((a) => { const rs = R.filter((r) => r.agente_id === a.id); return { a, contas: rs.length, valor: rs.reduce((s, r) => s + (+r.faturamento || 0), 0) }; }).filter((x) => !fE || x.a.equipe_id === fE);
  const top = porAg.filter((x) => x.contas).sort((p, q) => q.contas - p.contas || q.valor - p.valor).slice(0, 3);

  // rei da semana: só no mês vigente, semana atual (seg–sáb) dentro do mês, mínimo de 4 contas.
  // mês encerrado: recordista do mês (mais contas; desempate no faturamento).
  let rei = null, recordista = null;
  const mesAtual = mes === mesIso(hoje);
  if (mesAtual) {
    const seg = addD(hoje, -((dow(hoje) + 6) % 7)); const sab = addD(seg, 6);   // segunda a domingo; na segunda seguinte recomeça
    const ini = seg < `${mes}-01` ? `${mes}-01` : seg; const fimM = `${mes}-${String(ult).padStart(2, '0')}`; const fim = sab > fimM ? fimM : sab;
    const sem = doMes.filter((r) => r.data >= ini && r.data <= fim && r.agente_id && (!fE || r.equipe_id === fE));
    const cnt = {}; for (const r of sem) { const c = (cnt[r.agente_id] ??= { contas: 0, valor: 0 }); c.contas++; c.valor += +r.faturamento || 0; }
    const ord = Object.entries(cnt).sort((p, q) => q[1].contas - p[1].contas || q[1].valor - p[1].valor), best = ord[0];
    rei = { sem: `${fd(ini)} a ${fd(fim)}`, nome: null, disputa: [] };
    const MIN = reiMin(D.REI, seg); rei.min = MIN; rei.seg = seg;
    if (best && best[1].contas >= MIN) Object.assign(rei, { id: best[0], nome: agentes.find((a) => a.id === best[0])?.nome, ...best[1] });
    // quem ainda pode tomar o pódio até domingo: os próximos da semana (com o líder, ou rumo às 4 contas)
    rei.top3 = ord.slice(0, 3).map(([id, c]) => ({ id, nome: agentes.find((a) => a.id === id)?.nome || '—', equipe_id: agentes.find((a) => a.id === id)?.equipe_id, ...c }));
    rei.disputa = ord.filter(([id]) => id !== rei.id).slice(0, 5).map(([id, c]) => ({ id, nome: agentes.find((a) => a.id === id)?.nome || '—', ...c,
      falta: rei.id ? rei.contas - c.contas : Math.max(0, MIN - c.contas) }));
  } else if (top[0]) recordista = { nome: top[0].a.nome, contas: top[0].contas, valor: top[0].valor };

  const pot = POT.map(([n, c]) => [n, R.filter((r) => N(r.potencial) === N(n)).length, c]);
  const origens = {}; for (const r of R) { const o = (r.origem || 'Sem origem').trim(); origens[o] = (origens[o] || 0) + 1; }
  const orig = Object.entries(origens).sort((p, q) => q[1] - p[1]).map(([n, v], i) => [n, v, CORES[i % CORES.length]]);
  const leads = agentes.filter((a) => a.papel === 'agente' && (!fE || a.equipe_id === fE)).reduce((s, a) => s + leadsDe(a), 0);
  const convN = conv(R);
  const comCad = R.filter((r) => r.cadencia != null);
  const cad = comCad.length ? comCad.reduce((s, r) => s + r.cadencia, 0) / comCad.length : null;
  const cadEq = eqs.map((e) => { const rs = doMes.filter((r) => r.equipe_id === e.id && r.cadencia != null); return [e.nome, rs.length ? rs.reduce((s, r) => s + r.cadencia, 0) / rs.length : null]; });
  const cadAg = porAg.map((x) => { const rs = R.filter((r) => r.agente_id === x.a.id && r.cadencia != null); return { a: x.a, n: rs.length, m: rs.length ? rs.reduce((s, r) => s + r.cadencia, 0) / rs.length : null, acima: rs.filter((r) => r.cadencia > alerta).length }; }).filter((x) => x.m != null && x.m > alerta).sort((p, q) => q.m - p.m);
  const longas = comCad.filter((r) => r.cadencia > alerta).length;

  // closers
  const closers = agentes.filter((a) => a.papel === 'closer' && a.ativo && (!fE || !a.escopo_equipe_id || a.escopo_equipe_id === fE)).map((a) => {
    const base = a.escopo_equipe_id ? doMes.filter((r) => r.equipe_id === a.escopo_equipe_id) : doMes;
    const fech = doMes.filter((r) => r.auxiliar_id === a.id).length;
    const ae = cp.filter((x) => x.closer_id === a.id).reduce((s, x) => s + x.assumidas + x.espelhadas, 0);
    // prospectos (carteira em acompanhamento, total por dia) e a relação com os fechamentos do dia
    const pd = cp.filter((x) => x.closer_id === a.id && x.prospectos != null).sort((x, y) => (x.data < y.data ? -1 : 1));
    let pros = null;
    if (pd.length) {
      const dias = pd.map((x) => ({ d: x.data, p: +x.prospectos, f: doMes.filter((r) => r.auxiliar_id === a.id && r.data === x.data).length }));
      const media = dias.reduce((s, x) => s + x.p, 0) / dias.length;
      const ult7 = dias.slice(-7), ant7 = dias.slice(-14, -7), m = (L) => (L.length ? L.reduce((s, x) => s + x.p, 0) / L.length : null);
      const tend = m(ant7) ? (m(ult7) - m(ant7)) / m(ant7) * 100 : null;
      // correlação (Pearson) entre a carteira do dia e os fechamentos dos 3 dias seguintes (o prospecto leva alguns dias para pagar)
      let r = null;
      const pares = dias.slice(0, -1).map((x, k) => ({ p: x.p, f: dias.slice(k + 1, k + 4).reduce((s, y) => s + y.f, 0) }));
      if (pares.length >= 5) { const n = pares.length, mp = pares.reduce((s, x) => s + x.p, 0) / n, mf = pares.reduce((s, x) => s + x.f, 0) / n;
        const cov = pares.reduce((s, x) => s + (x.p - mp) * (x.f - mf), 0), vp = pares.reduce((s, x) => s + (x.p - mp) ** 2, 0), vf = pares.reduce((s, x) => s + (x.f - mf) ** 2, 0);
        r = vp && vf ? cov / Math.sqrt(vp * vf) : null; }
      let parada = 1; for (let k = dias.length - 1; k > 0 && dias[k].p === dias[k - 1].p; k--) parada++;   // dias seguidos com o mesmo número, até o último registro
      pros = { dias, media, tend, r, aprov: media ? fech / media : null, hoje: dias[dias.length - 1].p, parada };
    }
    return { a, fech, ae, pros, base: base.length, rot: a.rotulo || EQ(a.escopo_equipe_id)?.nome || 'Geral', ger: !a.escopo_equipe_id };
  });

  // série do potencial por dia
  SERIE = [...new Set(R.map((r) => r.data).filter(Boolean))].sort().map((d) => ({ d, v: POT.map(([n]) => R.filter((r) => r.data === d && N(r.potencial) === N(n)).length) }));

  return { eqs, empresa, EQ, contas: R.length, valor: R.reduce((s, r) => s + (+r.faturamento || 0), 0), metaTot, dias, top, rei, recordista, pot, orig, leads, convN, cad, cadEq, cadAg, longas, alerta, closers, porAg, metaAg, leadsDe, conv, doMes };
}

/* ---------------- tela ---------------- */
/* prospectos do closer: volume por dia (barras) com os fechamentos do dia (pontos) e a correlação entre os dois */
function blocoProspectos(c) {
  const P = c.pros, mx = Math.max(1, ...P.dias.map((x) => x.p));
  const tend = P.tend == null ? '' : P.tend > 5 ? ` Na última semana <span style="color:#1E6B43">subiu ${Math.round(P.tend)}%</span> em relação à semana anterior.`
    : P.tend < -5 ? ` Na última semana <span style="color:#A32D2D">caiu ${Math.round(-P.tend)}%</span> em relação à semana anterior.` : ' Na última semana ficou estável.';
  const barras = `<div style="display:flex;align-items:flex-end;gap:3px;height:92px;margin:8px 0 2px" role="img" aria-label="Prospectos acompanhados em cada dia">${P.dias.map((x) =>
    `<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%" title="${fdy(x.d)}: ${x.p} prospectos">
      <span style="font-size:11px;line-height:1.2">${x.p}</span><i style="display:block;width:100%;height:${Math.max(2, Math.round(x.p / mx * 60))}px;background:#F5C4B3;border-radius:3px 3px 0 0"></i>
      <span class="mut" style="font-size:10.5px;line-height:1.4">${x.d.slice(8, 10)}</span></div>`).join('')}</div>`;
  const rel = P.r == null ? 'Ainda são poucos dias para comparar prospectos e contas fechadas.'
    : P.r >= 0.25 ? 'Nos dias com mais prospectos, ele fechou mais contas nos dias seguintes.'
    : 'Ter mais prospectos não tem levado a mais contas fechadas.';
  return `<div class="clm"><span>Prospectos</span><b>${P.hoje}</b><span class="sm mut" style="grid-column:1/-1">${P.hoje} prospecto${P.hoje === 1 ? '' : 's'} em acompanhamento ${P.dias[P.dias.length - 1].d === today() ? 'hoje' : 'em ' + fdy(P.dias[P.dias.length - 1].d).slice(0, 5)}</span></div>
    <div class="sm" style="margin-top:4px">Média de <b>${n1(P.media)}</b> prospectos por dia neste mês.${tend}</div>
    ${P.parada >= 5 ? `<div class="sm" style="color:#A32D2D;margin-top:4px">Prospectos com o mesmo número há ${P.parada} dias. Confira se a planilha está sendo atualizada.</div>` : ''}
    ${barras}<div class="sm mut">Prospectos acompanhados em cada dia</div>
    <div class="sm" style="margin-top:8px"><b>${c.fech} conta${c.fech === 1 ? '' : 's'} fechada${c.fech === 1 ? '' : 's'} no mês</b>, com ${n1(P.media)} prospectos acompanhados por dia em média.</div>
    <div class="sm mut" style="margin-top:2px">${rel}</div>`;
}

export async function paginaResultados(ctx) {
  const SO = ctx.perfil?.perfil === 'financeiro';   // financeiro: só vendas e faturamento
  if (SO) UI.tab = 'des';
  let meses;
  try {
    meses = await mesesDisponiveis();
    if (!UI.mes || !meses.includes(UI.mes)) UI.mes = meses[0] || mesIso(today());
    D = await carregar(UI.mes);
  } catch (e) { return `<div class="card">Não foi possível carregar os resultados: ${esc(e.message)}</div>`; }

  const nomeMes = (iso) => `${MES[+iso.slice(5) - 1]} de ${iso.slice(0, 4)}`;
  const agsFiltro = D.agentes.filter((a) => a.papel === 'agente' && a.ativo && (!UI.eq || a.equipe_id === UI.eq));
  const filtros = `<div class="ctrls"><select id="rmes" aria-label="Mês">${(meses.length ? meses : [UI.mes]).map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select><select id="req" aria-label="Equipe"><option value="">Todas as equipes</option>${D.equipes.map((e) => `<option value="${e.id}" ${UI.eq === e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select><select id="rag" aria-label="Agente"><option value="">Todos os agentes</option>${agsFiltro.map((a) => `<option value="${a.id}" ${UI.ag === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select></div>`;
  const cab = `<div class="top"><div><h1>Dashboard</h1><div class="sub">${nomeMes(UI.mes)} · dados da planilha de resultados</div></div>${filtros}</div>
  ${SO ? '' : '<div class="row mb"><div class="tabs" id="tr" style="margin:0;flex:1">'}${SO ? '' : [['des', 'Desempenho geral'], ['conv', 'Conversão de leads']].map(([k, n]) => `<button data-v="${k}" class="${UI.tab === k ? 'on' : ''}">${n}</button>`).join('')}${SO ? '' : '</div></div>'}`;
  if (!meses.length || !D.rows.some((r) => mesIso(r.mes) === UI.mes)) return cab + `<div class="card"><div class="empty">${ic('star', 28)}<br>Sem resultados para ${nomeMes(UI.mes)}. Os dados entram quando a planilha enviar os resultados.</div></div>`;

  const ultD = `${UI.mes}-${String(new Date(+UI.mes.slice(0, 4), +UI.mes.slice(5, 7), 0).getDate()).padStart(2, '0')}`;
  const de = UI.de && UI.de.startsWith(UI.mes) ? UI.de : `${UI.mes}-01`, ate = UI.ate && UI.ate.startsWith(UI.mes) ? UI.ate : ultD;
  const per = UI.tab === 'conv' && (de !== `${UI.mes}-01` || ate !== ultD) ? { de: de <= ate ? de : ate, ate: de <= ate ? ate : de } : null;
  D.REI = await reiRegra();
  const F = calcular(UI.mes, per);
  // closer: o próprio card completo; dos outros closers, só a quantidade de auxílios (card abaixo)
  const ehCloser = ctx.perfil?.perfil === 'closer';
  if (ehCloser) F.closers = F.closers.filter((c) => c.a.id === ctx.perfil.agente_id);
  const agSel = UI.ag && agsFiltro.find((a) => a.id === UI.ag);
  let body = '';
  if (UI.tab === 'des') {
    if (agSel) {
      const x = F.porAg.find((p) => p.a.id === agSel.id) || { a: agSel, contas: 0, valor: 0 };
      const mi = F.metaAg(agSel);
      const pv = D.rows.filter((r) => mesIso(r.mes) === somaMes(UI.mes, -1) && r.agente_id === agSel.id).length;
      const temPv = D.rows.some((r) => mesIso(r.mes) === somaMes(UI.mes, -1));
      const daEq = F.porAg.filter((p) => p.a.equipe_id === agSel.equipe_id).sort((p, q) => q.contas - p.contas || q.valor - p.valor);
      const pos = daEq.findIndex((p) => p.a.id === agSel.id) + 1;
      const eqC = F.doMes.filter((r) => r.equipe_id === agSel.equipe_id).length;
      const rsA = F.doMes.filter((r) => r.agente_id === agSel.id); const cadA = rsA.filter((r) => r.cadencia != null);
      const cadM = cadA.length ? cadA.reduce((s, r) => s + r.cadencia, 0) / cadA.length : null;
      const ld = F.leadsDe(agSel), cv = F.conv(rsA);
      body = `<div class="grid rs1 mb"><div class="card"><h2>Referência individual</h2>${gauge(mi ? Math.round(x.contas / mi * 1000) / 10 : 0, 'Atingido')}<p class="sm mut" style="text-align:center;margin:6px 0 0">${x.contas} de ${mi} contas</p></div>
      <div class="grid" style="align-content:start"><div class="kpi big hl"><div class="l">Contas · ${esc(agSel.nome)}</div><div class="v">${x.contas}</div><div class="n">${temPv ? dtag(pctv(x.contas, pv)) + ' vs mês anterior (' + pv + ')' : ''}</div></div><div class="kpi"><div class="l">Faturamento</div><div class="v">${brl(x.valor)}</div></div></div>
      <div class="card"><h2>Na equipe</h2><dl class="lines"><div><dt>Equipe</dt><dd>${esc(F.EQ(agSel.equipe_id)?.nome || '')}</dd></div><div><dt>Posição</dt><dd>${x.contas ? pos + 'º em contas' : '—'}</dd></div><div><dt>Participação</dt><dd>${eqC ? n1(x.contas / eqC * 100) + '% das contas da equipe' : '—'}</dd></div>
      ${SO ? '' : `<div><dt>Cadência média</dt><dd>${cadM == null ? '—' : n2(cadM) + ' dias' + (cadM > F.alerta ? ' <span class="tag co">atenção</span>' : '')}</dd></div><div><dt>Conversão</dt><dd>${ld ? `${cv} de ${nf(ld)} leads (${n2(cv / ld * 100)}%)` : '—'}</dd></div>`}</dl></div></div>`;
    } else {
      const metaP = F.metaTot ? F.contas / F.metaTot * 100 : 0;
      const maisProd = F.eqs.slice().sort((a, b) => b.contas - a.contas)[0];
      body = `<div class="grid rs1 mb"><div class="grid" style="grid-template-rows:auto 1fr"><div class="kpi big hl"><div class="l">Contas${UI.eq ? ' · ' + esc(F.EQ(UI.eq)?.nome) : ''}</div><div class="v">${F.contas}</div><div class="n">${nomeMes(UI.mes)}</div></div>
      <div class="card"><h2>Meta do mês</h2>${gauge(metaP, 'Atingido')}<p class="sm mut" style="text-align:center;margin:6px 0 0">${F.contas} de ${F.metaTot || '—'} contas da meta</p></div></div>
      <div class="grid kcol"><div class="kpi"><div class="l">Média diária</div><div class="v">${F.dias ? n2(F.contas / F.dias) : '—'}</div></div><div class="kpi"><div class="l">Valor total</div><div class="v">${brl(F.valor)}</div></div><div class="kpi"><div class="l">Ticket médio</div><div class="v">${F.contas ? brl(F.valor / F.contas) : '—'}</div></div></div>
      <div class="card dest"><div class="dA">${F.rei ? (() => { const p1 = F.rei.top3?.[0]; return `<div class="kpi big hl"><div class="l">${p1 ? titRei(p1.id) : 'Rei ou rainha'} da semana</div>
        <div class="v" style="font-size:24px">${esc(p1?.nome || '—')}</div><div class="n">${p1 ? `${p1.contas} conta${p1.contas === 1 ? '' : 's'} · ${brl(p1.valor)}${p1.contas < F.rei.min ? ` · falta${F.rei.min - p1.contas === 1 ? '' : 'm'} ${F.rei.min - p1.contas} para as ${F.rei.min} contas do prêmio` : ` · prêmio de ${brl(reiValor(D.REI, F.rei.seg, p1.contas))}`}` : 'Nenhuma conta na semana ainda'}</div></div>`; })() : `<div class="kpi big hl"><div class="l">Recordista do mês</div><div class="v" style="font-size:24px">${esc(F.recordista?.nome || '—')}</div><div class="n">${F.recordista ? `${F.recordista.contas} contas · ${brl(F.recordista.valor)}` : ''}</div></div>`}${maisProd && !UI.eq ? `<div class="note">Equipe mais produtiva: <b>${esc(maisProd.nome)}</b>, com ${maisProd.contas} contas.</div>` : ''}</div>
      <div class="dB">${F.rei ? `<h2>Ranking da semana</h2><div class="list">${(F.rei?.top3 || []).slice(1).map((x, i) => `<div class="li" style="align-items:center"><span class="av">${i + 2}º</span><div class="tx"><b>${esc(x.nome)}</b><div class="sm mut">${esc(F.EQ(x.equipe_id)?.nome || '')}</div></div><div style="text-align:right"><div><span class="sora" style="font-size:20px;font-weight:600">${x.contas}</span> <span class="sm mut">conta${x.contas === 1 ? '' : 's'}</span></div><div class="sm">${brl(x.valor)}</div></div></div>`).join('') || '<div class="empty">Ninguém mais com contas na semana.</div>'}</div>` : `<h2>Destaques do mês</h2><div class="list">${F.top.map((x, i) => `<div class="li" style="align-items:center"><span class="av"${i === 0 ? ' style="background:var(--co);color:#fff"' : ''}>${i + 1}º</span><div class="tx"><b>${esc(x.a.nome)}</b><div class="sm mut">${esc(F.EQ(x.a.equipe_id)?.nome || '')}</div></div><div style="text-align:right"><div><span class="sora" style="font-size:20px;font-weight:600">${x.contas}</span> <span class="sm mut">contas</span></div><div class="sm">${brl(x.valor)}</div></div></div>`).join('') || '<div class="empty">Sem contas no mês.</div>'}</div>`}</div></div></div>
      <div class="grid ${SO ? '' : 'g2'} mb"><div class="card"><h2>Equipes</h2><div class="scroll"><table class="t"><thead><tr><th>Equipe</th><th class="n">Contas</th><th class="n">Valor</th><th class="n">Média 2 meses</th></tr></thead><tbody>${F.eqs.map((e) => `<tr><td style="white-space:nowrap"><b>${esc(e.nome)}</b></td><td class="n">${e.contas}</td><td class="n">${brl(e.valor)}</td><td class="n">${bimTxt(e)}</td></tr>`).join('')}${F.eqs.length > 1 ? `<tr style="border-top:2px solid var(--ln)"><td><b>Empresa</b></td><td class="n"><b>${F.empresa.contas}</b></td><td class="n"><b>${brl(F.empresa.valor)}</b></td><td class="n"><b>${bimTxt(F.empresa)}</b></td></tr>` : ''}</tbody></table></div>
      <h3 style="margin-top:18px">Meta por equipe (contas)</h3>${F.eqs.some((e) => e.meta) ? metaBars(F.eqs.filter((e) => e.meta)) : '<p class="sm mut">Meta da equipe não encontrada na planilha.</p>'}</div>
      ${SO ? '' : `<div class="card"><h2>Potencial das contas</h2>${donut(F.pot, nf(F.contas), 'contas no mês')}</div>`}</div>
      ${F.rei && F.top.length ? `<div class="card mb"><h2>Destaques do mês</h2><div class="grid g3" style="gap:12px">${F.top.map((x, i) => `<div style="display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--ln);border-radius:12px"><span class="av"${i === 0 ? ' style="background:var(--co);color:#fff"' : ''}>${i + 1}º</span><b style="flex:1;font-size:15px">${esc(String(x.a.nome || '').trim().split(/\s+/)[0])}</b><div style="text-align:right;line-height:1.2"><div><span class="sora" style="font-size:20px;font-weight:600">${x.contas}</span> <span class="sm mut">contas</span></div><div class="sm mut">${brl(x.valor)}</div></div></div>`).join('')}</div></div>` : ''}
      ${F.closers.length ? `<div class="card"><h2>Closers</h2><div class="cl2">${F.closers.map((c) => { const imp = c.base ? c.fech / c.base * 100 : 0, pr = c.ae ? c.fech / c.ae * 100 : null; return `<div class="clc"><div class="h"><b>${esc(c.a.nome)}</b><span>${esc(String(c.rot).toUpperCase())}</span></div>
      <div class="clm"><span>Impacto ${c.ger ? 'no geral' : 'na equipe'}</span><b>${n1(imp)}%</b><span class="tr"><i style="width:${Math.min(imp, 100)}%"></i></span><span class="sm mut" style="grid-column:1/-1">participou de ${c.fech} das ${c.base} contas ${c.ger ? 'das equipes' : 'da equipe'}</span></div>
      ${SO ? '' : `<div class="clm"><span>Efetividade</span><b>${pr == null ? '—' : n1(pr) + '%'}</b><span class="tr"><i style="width:${Math.min(pr || 0, 100)}%"></i></span><span class="sm mut" style="grid-column:1/-1">${pr == null ? 'sem assumidas e espelhadas registradas no mês' : `${c.fech} fechadas de ${c.ae} assumidas e espelhadas`}</span></div>`}${c.pros ? blocoProspectos(c) : ''}</div>`; }).join('')}</div></div>` : ''}`;
    }
  } else {
    const semLeadsDia = per && !D.LD.length;
    const barraPer = `<div class="card mb"><div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end"><label class="f" style="margin:0">De<input type="date" id="rde" value="${per ? per.de : de}" min="${UI.mes}-01" max="${ultD}"></label><label class="f" style="margin:0">Até<input type="date" id="rate" value="${per ? per.ate : ate}" min="${UI.mes}-01" max="${ultD}"></label>${per ? '<button class="btn s" id="rpertodo">Mês inteiro</button>' : ''}<span class="sm mut" style="flex:1;min-width:14em">${per ? `Período de ${fd(per.de)} a ${fd(per.ate)}.` : 'Escolha as datas para ver a conversão de um período.'}${semLeadsDia ? ' Os leads deste mês vieram só da planilha (total do mês), então a conversão do período não tem os leads por dia; envie o relatório do Master para ter por dia.' : ''}</span></div></div>`;
    const cv = F.leads ? F.convN / F.leads * 100 : 0;
    const maxCad = Math.max(10, ...F.cadEq.map(([, v]) => v || 0));
    body = barraPer + `<div class="grid rs1 mb"><div class="card"><h2>Leads convertidos</h2>${gauge(cv, 'Convertidos')}<p class="sm mut" style="text-align:center;margin:6px 0 0">${F.convN} convertidos de ${nf(F.leads)} leads</p></div>
    <div class="grid" style="align-content:start"><div class="kpi big"><div class="l">Leads recebidos</div><div class="v">${nf(F.leads)}</div><div class="n">${per ? `${fd(per.de)} a ${fd(per.ate)}` : nomeMes(UI.mes)}</div></div><div class="kpi"><div class="l">Cadência média</div><div class="v">${F.cad == null ? '—' : n2(F.cad) + ' dias'}</div><div class="n">${F.longas ? `${F.longas} conta${F.longas > 1 ? 's' : ''} com follow-up acima de ${F.alerta} dias` : 'do 1º contato ao fechamento'}</div></div></div>
    <div class="card"><h2>Cadência por equipe</h2><div class="bars" style="margin-top:8px">${F.cadEq.map(([n, v]) => `<div class="bar"><span class="nm">${esc(n)}</span><div class="tr"><div class="fl" style="width:${v == null ? 0 : v / maxCad * 100}%${v > F.alerta ? ';background:var(--co)' : ''}"></div></div><span class="v">${v == null ? '—' : n2(v) + ' dias'}</span></div>`).join('')}</div><p class="sm mut" style="margin-top:10px">Acima de ${F.alerta} dias o follow-up está longo. Os agentes nessa situação aparecem nos pontos de atenção do Resumo.</p></div></div>
    <div class="grid g2 mb"><div class="card">${(() => { const crm = F.orig.filter(([n]) => ['SERMA', 'MASTER'].includes(N(n))).reduce((t, [, v]) => t + v, 0); return `<div class="row" style="gap:8px;align-items:center;margin-bottom:6px"><h2 style="margin:0;flex:1">Contas por origem do lead</h2>${F.contas ? `<span class="tag co" title="Master + Serma: ${nf(crm)} de ${nf(F.contas)} contas">CRM (Master + Serma): ${n1(crm / F.contas * 100)}%</span>` : ''}</div>`; })()}${donut(F.orig, nf(F.contas), 'contas')}</div>
    <div class="card"><h2>Potencial das contas</h2>${donut(F.pot, nf(F.contas), 'contas no mês')}</div></div>
    <div class="card"><div class="row"><h2 style="margin:0">Potencial das contas por dia</h2><span class="sp"></span><div class="legend" style="margin:0">${POT.map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('')}</div></div><div class="fig" id="fpot" style="height:260px;margin-top:10px"></div></div>`;
  }
  // datas de ouro: no topo do desempenho, para todos que veem o dashboard
  if (UI.tab === 'des' && !SO) body = cardDatasOuro(F.doMes, { sub: nomeMes(UI.mes) + (agSel ? ' · ' + agSel.nome : UI.eq ? ' · ' + (F.EQ(UI.eq)?.nome || '') : '') }) + body;
  if (ehCloser && UI.tab !== 'conv') {
    const { data: AX } = await sb.rpc('auxilios_closers', { p_mes: `${UI.mes}-01` });
    if (AX?.length) { const mx = Math.max(1, ...AX.map((x) => x.auxilios));
      body += `<div class="card" style="margin-top:14px"><h2>Auxílios dos closers no mês</h2><div class="list">${AX.map((x, i) => `<div class="li"${x.closer_id === ctx.perfil.agente_id ? ' style="background:var(--bg2,#f6f3ee);border-radius:10px;padding-left:8px"' : ''}><span class="bd2">${i + 1}º</span><div class="tx"><b class="sm">${esc(x.nome)}${x.closer_id === ctx.perfil.agente_id ? ' (você)' : ''}</b><div class="sm mut">${esc(String(x.rotulo).toUpperCase())}</div></div><b style="font-size:18px">${x.auxilios}</b></div>`).join('')}</div></div>`; }
  }
  return cab + body;
}

export function acoesResultados(e, ctx, render) {
  if (ctx.rota !== 'resultados') return;
  const t = e.target;
  if (e.type === 'change') {
    if (t.id === 'rmes') { UI.mes = t.value; UI.ag = ''; UI.de = ''; UI.ate = ''; return render(); }
    if (t.id === 'rde' || t.id === 'rate') { UI[t.id === 'rde' ? 'de' : 'ate'] = t.value || ''; return render(); }
    if (t.id === 'req') { UI.eq = t.value; UI.ag = ''; return render(); }
    if (t.id === 'rag') { UI.ag = t.value; return render(); }
    return;
  }
  const b = t.closest('button'); if (!b) return;
  if (b.id === 'rpertodo') { UI.de = ''; UI.ate = ''; return render(); }
  const seg = b.closest('#tr'); if (seg && b.dataset.v) { UI.tab = b.dataset.v; render(); }
}

/* rosca interativa: ao passar o mouse na fatia ou na legenda, o centro mostra a quantidade e o percentual */
if (!window.__dnHover) {
  window.__dnHover = true;
  const marcar = (alvo, on) => {
    const box = alvo.closest('.dn'); if (!box) return; const k = alvo.dataset.dn, fat = box.querySelector(`path[data-dn="${k}"]`);
    box.classList.toggle('foco', on);
    box.querySelectorAll('[data-dn]').forEach((x) => x.classList.toggle('on', on && x.dataset.dn === k));
    const c = box.querySelector('.dnc'), sb2 = box.querySelector('.dns');
    if (on && fat) { c.textContent = fat.dataset.v; sb2.textContent = `${fat.dataset.n} · ${fat.dataset.p}`; } else { c.textContent = c.dataset.o; sb2.textContent = sb2.dataset.o; }
  };
  document.addEventListener('mouseover', (e) => { const t = e.target.closest?.('.dn [data-dn]'); if (t) marcar(t, true); });
  document.addEventListener('mouseout', (e) => { const t = e.target.closest?.('.dn [data-dn]'); if (t && !t.contains(e.relatedTarget)) marcar(t, false); });
}
