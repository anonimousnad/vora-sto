/* Evolução dos últimos meses (3, 6 ou 12): contas por mês em barras, meta tracejada, mês atual com projeção,
   destaques e tabela mês a mês. Usado na ficha do agente, no Meu perfil do agente e no Meu perfil do head. */
import { sb } from './sb.js';
import { esc, MES } from './ui.js';

const EV = { n: 6 };
const N = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const br = (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
const ab = (m) => MES[+m.slice(5, 7) - 1].slice(0, 3).toLowerCase();
async function todas(q) { const out = []; for (let i = 0; ; i += 1000) { const { data, error } = await q().range(i, i + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) return out; } }
function meses(n) { const h = new Date(), out = []; for (let i = n - 1; i >= 0; i--) { const d = new Date(h.getFullYear(), h.getMonth() - i, 1); out.push(d.toLocaleDateString('sv').slice(0, 7)); } return out; }
// projeção do mês atual: dias úteis (seg a sáb) passados contra o total do mês
function projecao(n, mes) {
  const [y, m] = mes.split('-').map(Number), hoje = new Date().toLocaleDateString('sv'); let tot = 0, pas = 0;
  for (let k = 1; k <= new Date(y, m, 0).getDate(); k++) { const iso = `${mes}-${String(k).padStart(2, '0')}`; if (new Date(iso + 'T12:00:00').getDay() !== 0) { tot++; if (iso < hoje) pas++; } }
  return pas ? Math.round(n / pas * tot) : null;
}

/* modo: 'ficha' (agente, com posição na equipe), 'eu' (o próprio agente) ou 'head' (a equipe inteira) */
export async function cardEvolucao({ modo, agente, equipeId, equipeNome }) {
  const ms = meses(EV.n), de = ms[0] + '-01';
  try {
    const sel = 'agente_id, equipe_id, data, faturamento';
    const q = modo === 'head' || (modo === 'ficha' && equipeId)
      ? () => sb.from('resultados_contas').select(sel).eq('equipe_id', equipeId).gte('data', de).order('id')
      : () => sb.from('resultados_contas').select(sel).eq('agente_id', agente.id).gte('data', de).order('id');
    const [C, rr, cf] = await Promise.all([
      modo !== 'head' || equipeId ? todas(q) : Promise.resolve([]),
      sb.from('resultados_resumo').select('mes, chave, valor').gte('mes', de).like('chave', modo === 'head' ? 'meta_equipe:%' : 'meta_agente:%'),
      sb.from('configuracoes').select('valor').eq('chave', 'meta_individual').maybeSingle(),
    ]);
    const nomes = modo === 'head' ? [] : [agente.nome, ...(agente.agente_nomes || []).map((x) => x.nome)].map(N);
    const metaDe = (m) => {
      const l = (rr.data || []).filter((r) => String(r.mes).slice(0, 7) === m);
      if (modo === 'head') { const k = l.find((r) => N(r.chave.slice(12)).split(' ')[0] === N(equipeNome).split(' ')[0]); return k ? +k.valor : null; }
      const k = l.find((r) => nomes.includes(N(r.chave.slice(12)))); return k ? +k.valor : cf.data?.valor != null ? +cf.data.valor : null;
    };
    const linhas = ms.map((m) => {
      const doMes = C.filter((r) => r.data?.startsWith(m)), meu = modo === 'head' ? doMes : doMes.filter((r) => r.agente_id === agente.id);
      const n = meu.length, fat = meu.reduce((s, r) => s + (+r.faturamento || 0), 0);
      let pos = null;
      if (modo === 'ficha' && n) { const cont = {}; for (const r of doMes) cont[r.agente_id] = (cont[r.agente_id] || 0) + 1; pos = Object.values(cont).filter((v) => v > n).length + 1; }
      return { m, n, fat, ticket: n ? fat / n : 0, pos, meta: metaDe(m) };
    });
    const atual = linhas[linhas.length - 1], fech = linhas.slice(0, -1), proj = projecao(atual.n, atual.m);
    if (!linhas.some((l) => l.n)) return `<div class="card mb"><h2>Evolução</h2><div class="empty">Sem contas nos últimos ${EV.n} meses.</div></div>`;
    const media = fech.length ? Math.round(fech.reduce((s, l) => s + l.n, 0) / fech.length) : atual.n;
    const melhor = [...linhas].sort((a, b) => b.n - a.n)[0];
    const comMeta = fech.filter((l) => l.meta != null), bateu = comMeta.filter((l) => l.n >= l.meta).length;
    const ult3 = fech.slice(-3).map((l) => l.n), tend = ult3.length >= 2 ? Math.sign(ult3[ult3.length - 1] - ult3[0]) : 0;
    const tendTx = tend > 0 ? ['subindo', 'ok', '↗'] : tend < 0 ? ['caindo', 'co', '↘'] : ['estável', 'ln', '→'];
    // gráfico (SVG): barras, meta tracejada e projeção do mês atual
    const W = 640, H = 200, pl = 30, pb = 24, pt = 10, max = Math.max(1, ...linhas.map((l) => Math.max(l.n, l.meta || 0)), proj || 0) * 1.12;
    const bw = (W - pl) / linhas.length, y = (v) => pt + (H - pt - pb) * (1 - v / max), bar = Math.min(34, bw * .55);
    const passo = max > 160 ? 50 : max > 80 ? 20 : max > 40 ? 10 : max > 15 ? 5 : 2, grade = []; for (let v = 0; v <= max; v += passo) grade.push(v);
    const svg = `<svg class="evg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Contas por mês nos últimos ${EV.n} meses">
      ${grade.map((v) => `<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${pl - 6}" y="${y(v) + 4}" class="gt" text-anchor="end">${v}</text>`).join('')}
      ${linhas.map((l, i) => { const x = pl + bw * i + (bw - bar) / 2, ehAtual = i === linhas.length - 1;
        const tip = `${MES[+l.m.slice(5, 7) - 1]}: ${l.n} conta${l.n === 1 ? '' : 's'} · ${br(l.fat)}${l.meta != null ? ` · meta ${l.meta}` : ''}${ehAtual && proj != null ? ` · projeção ${proj}` : ''}`;
        return `<g data-tip="${esc(tip)}">${ehAtual && proj != null && proj > l.n ? `<rect x="${x}" y="${y(proj)}" width="${bar}" height="${y(l.n) - y(proj)}" class="bpj" rx="4"/>` : ''}
          <rect x="${x}" y="${y(l.n)}" width="${bar}" height="${Math.max(0, H - pb - y(l.n))}" class="${ehAtual ? 'bat' : 'bm'}" rx="4"/>
          <rect x="${pl + bw * i}" y="${pt}" width="${bw}" height="${H - pt - pb}" fill="transparent"/>
          <text x="${x + bar / 2}" y="${H - 7}" class="gt" text-anchor="middle">${ab(l.m)}</text>
          ${l.n ? `<text x="${x + bar / 2}" y="${y(l.n) - 4}" class="gv" text-anchor="middle">${l.n}</text>` : ''}</g>`; }).join('')}
      ${linhas.map((l, i) => (l.meta != null ? `<line x1="${pl + bw * i + 4}" x2="${pl + bw * (i + 1) - 4}" y1="${y(l.meta)}" y2="${y(l.meta)}" class="mt"/>` : '')).join('')}
    </svg>`;
    const seta = (a, b) => (b == null ? '' : a > b ? `<span class="evu">↗ +${a - b}</span>` : a < b ? `<span class="evd">↘ −${b - a}</span>` : '<span class="mut">=</span>');
    const tab = `<table class="t evt"><thead><tr><th>Mês</th><th class="n">Contas</th><th class="n">Faturamento</th><th class="n">Ticket</th>${modo === 'ficha' ? '<th class="n">Na equipe</th>' : ''}<th class="n">Meta</th><th class="n">vs mês anterior</th></tr></thead><tbody>
      ${[...linhas].reverse().map((l, i, a) => { const ant = a[i + 1]; const ehAtual = i === 0;
        return `<tr><td>${MES[+l.m.slice(5, 7) - 1]}${ehAtual ? ' <span class="sm mut">(até hoje)</span>' : ''}</td><td class="n">${l.n}</td><td class="n">${br(l.fat)}</td><td class="n">${l.n ? br(l.ticket) : '—'}</td>${modo === 'ficha' ? `<td class="n">${l.pos ? l.pos + 'º' : '—'}</td>` : ''}<td class="n">${l.meta == null ? '—' : l.n >= l.meta ? `<span class="tag ok">${l.meta} ✓</span>` : l.meta}</td><td class="n">${ehAtual ? '<span class="sm mut">em andamento</span>' : seta(l.n, ant?.n)}</td></tr>`; }).join('')}</tbody></table>`;
    const tit = modo === 'eu' ? 'Minha evolução' : modo === 'head' ? 'Evolução da equipe' : 'Evolução';
    return `<div class="card mb evc"><div class="row" style="gap:6px;flex-wrap:wrap"><h2 style="margin:0">${tit}</h2><span class="sp"></span>${[3, 6, 12].map((k) => `<button class="evb ${EV.n === k ? 'on' : ''}" data-evn="${k}">${k} meses</button>`).join('')}</div>
      <div class="kpis evk"><div class="kpi"><div class="l">Média por mês</div><div class="v">${media} contas</div></div><div class="kpi"><div class="l">Melhor mês</div><div class="v">${ab(melhor.m)} · ${melhor.n}</div></div>
        <div class="kpi"><div class="l">Tendência</div><div class="v"><span class="tag ${tendTx[1]}">${tendTx[2]} ${tendTx[0]}</span></div></div>${comMeta.length ? `<div class="kpi"><div class="l">Bateu a meta</div><div class="v">${bateu} de ${comMeta.length}</div></div>` : ''}</div>
      <div class="evl sm"><span><i class="bm"></i>contas no mês</span><span><i class="bpj"></i>projeção do mês atual</span>${linhas.some((l) => l.meta != null) ? `<span><i class="mt"></i>meta${modo === 'head' ? ' da equipe' : ''}</span>` : ''}</div>
      ${svg}<div class="scroll">${tab}</div></div>`;
  } catch (e) { return `<div class="card mb"><h2>Evolução</h2><div class="empty">Não foi possível carregar: ${esc(e.message)}</div></div>`; }
}

export function acoesEvolucao(e, render) {
  if (e.type !== 'click') return;
  const b = e.target.closest('[data-evn]'); if (!b) return;
  EV.n = +b.dataset.evn; render();
}
