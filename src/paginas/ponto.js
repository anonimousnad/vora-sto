/* Ponto: "Meu ponto" (agentes, closers, suporte e TI batem) e "Ponto" (o suporte gerencia; a diretoria acompanha).
   Regras:
   · 6 batidas por dia (entrada, almoço, volta, pausa, volta, saída), cada uma só uma vez e com a hora do servidor.
   · Dia de expediente = dia em que alguém bateu ponto. Quem não bateu e não tem justificativa, faltou.
   · Atraso: qualquer minuto depois do horário. Entrada: 2 por mês tolerados, o 3º gera alerta para advertir ou multar.
     Almoço (1h) e pausa (10 min) estourados (mais de 2 min a mais): mais de 2 no mês gera alerta e um aviso no mês.
   · Banco de horas: trabalhado − jornada (8h) nos dias com entrada e saída. Não vira hora extra; serve para negociar.
   · Errou a batida? A pessoa pede correção e o suporte decide (a do suporte, outra pessoa do suporte ou a diretoria). */
import { sb, tudo } from '../sb.js';
import { $, esc, fdy, WD, MES, dow, addD, today, toast, modal, closeM, lembrar, pl } from '../ui.js';
import { curta } from '../datas.js';

export const TIPOS = [['entrada', 'Entrada'], ['almoco_saida', 'Saída para almoço'], ['almoco_volta', 'Volta do almoço'], ['pausa_saida', 'Saída para pausa'], ['pausa_volta', 'Volta da pausa'], ['saida', 'Saída']];
const CURTO = { entrada: 'Entrada', almoco_saida: 'Almoço', almoco_volta: 'Volta', pausa_saida: 'Pausa', pausa_volta: 'Volta', saida: 'Saída' };
const PADRAO = { entrada: '10:00', almoco_saida: '13:00', almoco_volta: '14:00', pausa_saida: '17:00', pausa_volta: '17:10', saida: '19:00', almoco_min: 60, pausa_min: 10, jornada_min: 480, jornada_sabado_min: 270, entrada_sabado: '09:00', saida_sabado: '14:00', almoco_sabado_min: 30, tolerancia_atrasos: 2, tolerancia_pausas: 2, tolerancia_pausa_min: 2 };
const JUST = ['Atestado', 'Férias', 'Folga', 'Feriado', 'Afastamento', 'Falta justificada', 'Falta'];
// sábado tem horário reduzido: sem pausa (4 batidas) e jornada própria (padrão 9h às 14h com 30 min de almoço = 4h30)
export const tiposDoDia = (dia) => (dow(dia) === 6 ? TIPOS.filter(([k]) => !k.startsWith('pausa')) : TIPOS);
// heads e STO: a pausa de 10 min é opcional (obrigatórias são 4 batidas); podem bater ou pular a pausa
export const SEM_PAUSA = new Set(['lider', 'admin']);
const obrigatorias = (dia, perfil) => tiposDoDia(dia).filter(([k]) => !(SEM_PAUSA.has(perfil) && k.startsWith('pausa')));
// pausa pulada fica no banco: vale em qualquer computador
const pulouPausa = async (pid, dia) => { const { data } = await sb.from('ponto_pausa_pulada').select('dia').eq('perfil_id', pid).eq('dia', dia).limit(1).then((r) => r, () => ({ data: [] })); return !!data?.length; };
const jornadaDo = (dia, cfg) => (dow(dia) === 6 ? cfg.jornada_sabado_min ?? 270 : cfg.jornada_min);
const nomeTipo = (t) => TIPOS.find(([k]) => k === t)?.[1] || t;
const UI = lembrar('ponto', { mes: null, aba: 'hoje', pessoa: '' }, ['mes', 'aba', 'pessoa']);
const UIm = lembrar('meuponto', { mes: null }, ['mes']);

/* ---------- horas ---------- */
const hSP = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const minTs = (ts) => { const s = hSP(ts); return +s.slice(0, 2) * 60 + +s.slice(3, 5); };
const minStr = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
export const fmtMin = (m, sinal = false) => { if (m == null) return '—'; const n = Math.abs(Math.round(m)); return `${sinal ? (m < 0 ? '−' : m > 0 ? '+' : '') : m < 0 ? '−' : ''}${Math.floor(n / 60)}h${String(n % 60).padStart(2, '0')}`; };
const mesAtual = () => today().slice(0, 7);
const fimMes = (m) => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(y, mm, 0).getDate()).padStart(2, '0')}`; };
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const meses = (n = 6) => [...Array(n)].map((_, i) => { const d = new Date(+mesAtual().slice(0, 4), +mesAtual().slice(5) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });

/* liga e desliga o ponto (Configurações · ponto_ativo = { ativo, desde }). Desligado: nada é contado (faltas, atrasos, alertas)
   e o ponto some das telas; ligado: só conta a partir da data em que foi ativado. */
let DESDE = null;
// configurações do ponto mudam raramente: guardadas por 2 min (antes era uma consulta a cada tela)
const CFG = {};
const cfgPonto = async (chave) => {
  const c = CFG[chave]; if (c && Date.now() - c.em < 120e3) return c.v;
  const { data, error } = await sb.from('configuracoes').select('valor').eq('chave', chave).maybeSingle();
  if (error) throw error;
  CFG[chave] = { em: Date.now(), v: data?.valor ?? null }; return CFG[chave].v;
};
const esquecerCfg = () => { for (const k in CFG) delete CFG[k]; };
export async function pontoAtivo() {
  const v = await cfgPonto('ponto_ativo'); DESDE = v?.ativo ? v.desde || null : null;
  return !!v?.ativo;
}
async function ligarPonto(ativo, render) {
  if (!confirm(ativo ? 'Ativar o ponto? A partir de hoje faltas, atrasos e alertas passam a contar para todos.' : 'Desativar o ponto? Faltas, atrasos e alertas param de contar e o ponto some das telas.')) return;
  esquecerCfg();
  const { error } = await sb.from('configuracoes').upsert({ chave: 'ponto_ativo', valor: { ativo, desde: ativo ? today() : null } });
  if (error) return toast(error.message);
  toast(ativo ? 'Ponto ativado.' : 'Ponto desativado.'); location.reload();
}

/* Escala do sábado: horário padrão de início aos sábados (no padrão do ponto) e sábados com horário próprio.
   Usado pela promoção Primeira do dia (a janela do sábado começa no início do expediente). */
async function formEscala(render) {
  const cfg = await config();
  const { data: E } = await sb.from('escala_dias').select('*').gte('data', today()).order('data');
  modal(`<h2>Escala do sábado</h2><form class="form" id="fesc">
    <label class="f">Início do expediente aos sábados (padrão)<input type="time" id="escpad" value="${cfg.entrada_sabado || '09:00'}" required></label>
    <div class="lsec" style="margin-top:6px">Sábados com horário diferente</div>
    <div class="list" id="esclist">${(E || []).map((x) => `<div class="li"><div class="tx"><b class="sm">${fdy(x.data)}</b><div class="sm mut">início às ${String(x.entrada).slice(0, 5)}${x.obs ? ' · ' + esc(x.obs) : ''}</div></div><button type="button" class="btn s" data-escdel="${x.data}">Tirar</button></div>`).join('') || '<div class="sm mut">Nenhum. Todos os sábados seguem o padrão.</div>'}</div>
    <div class="fr" style="margin-top:8px"><label class="f">Sábado<input type="date" id="escd"></label><label class="f">Início<input type="time" id="esch"></label></div>
    <label class="f">Observação (opcional)<input id="esco" maxlength="80" placeholder="Ex.: mutirão de fim de mês"></label>
    <div class="err" id="escerr"></div><div class="foot"><button type="button" class="btn" data-close>Fechar</button><button class="btn p">Salvar</button></div></form>`);
  document.querySelectorAll('[data-escdel]').forEach((b) => b.addEventListener('click', async () => {
    const { error } = await sb.from('escala_dias').delete().eq('data', b.dataset.escdel); if (error) return toast(error.message);
    toast('Sábado volta ao padrão.'); formEscala(render);
  }));
  $('#fesc').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#escerr');
    const { data: atual } = await sb.from('configuracoes').select('valor').eq('chave', 'ponto_horarios').maybeSingle();
    esquecerCfg();
    const r1 = await sb.from('configuracoes').upsert({ chave: 'ponto_horarios', valor: { ...PADRAO, ...(atual?.valor || {}), entrada_sabado: $('#escpad').value } });
    if (r1.error) return (err.textContent = r1.error.message);
    const d = $('#escd').value, h = $('#esch').value;
    if (d || h) {
      if (!d || !h) return (err.textContent = 'Para um sábado específico, preencha a data e o horário.');
      if (new Date(d + 'T12:00:00').getDay() !== 6) return (err.textContent = 'Essa data não é sábado.');
      const r2 = await sb.from('escala_dias').upsert({ data: d, entrada: h, obs: $('#esco').value.trim() || null });
      if (r2.error) return (err.textContent = r2.error.message);
    }
    toast('Escala salva.'); formEscala(render);
  });
}

async function config() {
  return { ...PADRAO, ...((await cfgPonto('ponto_horarios')) || {}) };
}

/* ---------- análise de um dia e de um período ---------- */
/* justificativa do dia: para todos, para a conta ou para o agente (quem não tem conta) */
function justDe(J, pid, dia, agenteId = null) { return J.find((j) => ((!j.perfil_id && !j.agente_id) || j.perfil_id === pid || (agenteId && j.agente_id === agenteId)) && j.inicio <= dia && j.fim >= dia)?.tipo || null; }

export function analisarDia(dia, B, just, expediente, cfg, hoje = today(), perfil = null) {
  const nb = Object.keys(B).length;
  if (just && just !== 'Falta') return { st: just, cls: 'ln', abonado: true, nb };
  if (just === 'Falta' || (!nb && expediente && dia < hoje)) return { st: 'Falta', cls: 'co', falta: true, nb };
  if (!nb) return expediente || dia === hoje ? { st: dia === hoje ? 'Sem batida' : '—', cls: '', nb } : null;
  const m = (t) => (B[t] ? minTs(B[t].hora) : null);
  const ent = m('entrada'), as = m('almoco_saida'), av = m('almoco_volta'), ps = m('pausa_saida'), pv = m('pausa_volta'), sa = m('saida');
  // sábado: 9h às 14h com 30 min de almoço, sem pausa
  const sab = dow(dia) === 6, almDia = sab ? (cfg.almoco_sabado_min ?? 30) : cfg.almoco_min;
  const atraso = ent != null ? Math.max(0, ent - minStr(sab ? cfg.entrada_sabado || '09:00' : cfg.entrada)) : 0;
  const alm = as != null && av != null ? av - as : null, pau = ps != null && pv != null ? pv - ps : null;
  const folga = cfg.tolerancia_pausa_min ?? 2, est = (v) => (v > folga ? v : 0);   // até 2 min a mais não conta como estouro
  const estAlm = alm != null ? est(alm - almDia) : 0, estPau = pau != null ? est(pau - cfg.pausa_min) : 0;
  const req = obrigatorias(dia, perfil).length, incompleto = nb < req && dia < hoje;
  let trab = null, saldo = null;
  if (ent != null && sa != null) { trab = sa - ent - (alm ?? almDia) - Math.max(0, (pau ?? cfg.pausa_min) - cfg.pausa_min); saldo = trab - jornadaDo(dia, cfg); }
  const st = incompleto ? 'Incompleto' : atraso ? 'Atraso' : estAlm || estPau ? 'Estourou' : nb < req ? 'Em andamento' : 'Completo';
  return { st, cls: incompleto || atraso ? 'co' : estAlm || estPau ? 'yl' : nb < req ? '' : 'ok', nb, atraso, estAlm, estPau, incompleto, trab, saldo };
}

/* dias do período de uma pessoa: expediente, dias com batida dela ou com justificativa */
/* semConta: quem não bate ponto no sistema só tem falta quando ela é lançada à mão */
export function analisarPeriodo(pid, ini, fim, BAT, J, EXP, cfg, { agenteId = null, semConta = false, perfil = null } = {}) {
  const hoje = today(), dias = [], tot = { atrasos: 0, minAtraso: 0, estouros: 0, faltas: 0, incompletos: 0, saldo: 0, trab: 0, dias: 0 };
  const minhas = {}; for (const b of BAT) if (b.perfil_id === pid) (minhas[b.dia] ??= {})[b.tipo] = b;
  for (let d = DESDE && DESDE > ini ? DESDE : ini; d <= fim && d <= hoje; d = addD(d, 1)) {
    const B = minhas[d] || {}, just = justDe(J, pid, d, agenteId), exp = !semConta && EXP.has(d);
    if (dow(d) === 0 && !Object.keys(B).length) continue;
    const r = analisarDia(d, B, just, exp, cfg, hoje, perfil); if (!r) continue;
    dias.push({ dia: d, B, ...r });
    if (r.atraso) { tot.atrasos++; tot.minAtraso += r.atraso; }
    tot.estouros += (r.estAlm ? 1 : 0) + (r.estPau ? 1 : 0);
    if (r.falta) tot.faltas++;
    if (r.incompleto) tot.incompletos++;
    if (r.saldo != null) { tot.saldo += r.saldo; tot.trab += r.trab; tot.dias++; }
  }
  return { dias, tot };
}

async function carregar(ini, fim, pid = null) {
  const qb = () => { let q = sb.from('ponto_batidas').select('perfil_id, dia, tipo, hora, origem, hora_original').gte('dia', ini).lte('dia', fim).order('dia').order('id'); return pid ? q.eq('perfil_id', pid) : q; };
  const [b, j, e] = await Promise.all([
    tudo(qb),
    sb.from('ponto_justificativas').select('*').lte('inicio', fim).gte('fim', ini).order('inicio', { ascending: false }),
    sb.rpc('ponto_dias_expediente', { p_ini: ini, p_fim: fim }),
  ]);
  const erro = [b, j, e].find((r) => r.error)?.error; if (erro) throw erro;
  // antes da ativação do ponto nada conta: batidas e dias de expediente começam na data de ativação
  const ok = (d) => !DESDE || d >= DESDE;
  return { BAT: (b.data || []).filter((x) => ok(x.dia)), J: j.data || [], EXP: new Set((e.data || []).map((x) => (typeof x === 'string' ? x : x.ponto_dias_expediente)).filter(ok)) };
}

/* ---------- espelho (tabela do mês) ---------- */
function tabelaEspelho(P, opts = {}) {
  const linhas = P.dias.map((d) => `<tr${d.atraso ? ' class="patrl"' : ''}><td style="white-space:nowrap">${WD[dow(d.dia)]} ${curta(d.dia).slice(0, 5)}</td>
    ${TIPOS.map(([t]) => { const b = d.B[t]; return `<td class="n${t === 'entrada' && d.atraso ? ' patr' : ''}">${b ? `${hSP(b.hora)}${b.origem !== 'batida' ? '<sup title="Corrigida">*</sup>' : ''}` : '<span class="mut">—</span>'}</td>`; }).join('')}
    <td class="n">${d.trab != null ? fmtMin(d.trab) : '—'}</td><td class="n">${d.saldo != null ? fmtMin(d.saldo, true) : '—'}</td>
    <td><span class="tag ${d.atraso && !d.incompleto ? 'atr' : d.cls}">${esc(d.st)}</span>${d.atraso ? ` <span class="sm patr">${d.atraso} min de atraso</span>` : ''}${d.estAlm ? ` <span class="sm mut">almoço +${d.estAlm}</span>` : ''}${d.estPau ? ` <span class="sm mut">pausa +${d.estPau}</span>` : ''}</td>
    ${opts.corrigir ? `<td>${d.dia <= today() && !d.abonado ? `<button class="btn s" data-ppcorr="${d.dia}">Pedir correção</button>` : ''}</td>` : ''}</tr>`).join('');
  return `<div class="scroll"><table class="t fut"><thead><tr><th>Dia</th>${TIPOS.map(([t]) => `<th class="n">${CURTO[t]}</th>`).join('')}<th class="n">Trabalhado</th><th class="n">Saldo</th><th>Situação</th>${opts.corrigir ? '<th></th>' : ''}</tr></thead>
    <tbody>${linhas || `<tr><td colspan="${opts.corrigir ? 11 : 10}" class="mut">Nenhum dia de expediente no período.</td></tr>`}</tbody></table></div>
    <p class="sm mut">* batida corrigida. Saldo = trabalhado − 8h, nos dias com entrada e saída.</p>`;
}
function kpisEspelho(t, cfg, acum) {
  const k = (l, v, n = '', cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  return `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(9em,1fr))">
    ${k('Banco do mês', fmtMin(t.saldo, true), acum != null ? `acumulado ${fmtMin(acum, true)}` : 'não vira hora extra')}
    ${k('Atrasos na entrada', t.atrasos, `${cfg.tolerancia_atrasos} tolerados no mês${t.minAtraso ? ` · ${t.minAtraso} min` : ''}`, t.atrasos > cfg.tolerancia_atrasos ? 'al' : '')}
    ${k('Almoço/pausa estourados', t.estouros, `${cfg.tolerancia_pausas} tolerados no mês`, t.estouros > cfg.tolerancia_pausas ? 'al' : '')}
    ${k('Faltas', t.faltas, t.incompletos ? `${pl(t.incompletos, 'dia incompleto', 'dias incompletos')}` : '', t.faltas ? 'al' : '')}</div>`;
}

function imprimirEspelho(nome, mes, P, cfg) {
  const w = window.open('', '_blank'); if (!w) return toast('Libere as janelas do navegador para imprimir.');
  const t = P.tot;
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Espelho de ponto · ${esc(nome)} · ${nomeMes(mes)}</title>
  <style>body{font:12px/1.4 system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0}p{margin:4px 0 14px;color:#555}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}th{background:#f2f2f2}.n{text-align:right}.tot{margin-top:12px}.ass{margin-top:48px;display:flex;gap:60px}.ass div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center}.atr{color:#B42318;font-weight:600}tr.atr td{background:#FDECEC}</style></head><body>
  <h1>Espelho de ponto</h1><p>${esc(nome)} · ${nomeMes(mes)} · expediente ${cfg.entrada}–${cfg.saida}, almoço ${cfg.almoco_saida}–${cfg.almoco_volta}, pausa ${cfg.pausa_saida}–${cfg.pausa_volta}</p>
  <table><thead><tr><th>Dia</th>${TIPOS.map(([, n]) => `<th class="n">${n}</th>`).join('')}<th class="n">Trabalhado</th><th class="n">Saldo</th><th>Situação</th></tr></thead><tbody>
  ${P.dias.map((d) => `<tr${d.atraso ? ' class="atr"' : ''}><td>${WD[dow(d.dia)]} ${curta(d.dia)}</td>${TIPOS.map(([k]) => `<td class="n${k === 'entrada' && d.atraso ? ' atr' : ''}">${d.B[k] ? hSP(d.B[k].hora) + (d.B[k].origem !== 'batida' ? '*' : '') : '—'}</td>`).join('')}<td class="n">${d.trab != null ? fmtMin(d.trab) : '—'}</td><td class="n">${d.saldo != null ? fmtMin(d.saldo, true) : '—'}</td><td${d.atraso ? ' class="atr"' : ''}>${esc(d.st)}${d.atraso ? ` (${d.atraso} min de atraso)` : ''}</td></tr>`).join('')}
  </tbody></table><div class="tot">Banco do mês: <b>${fmtMin(t.saldo, true)}</b> · Atrasos na entrada: <b>${t.atrasos}</b> · Almoço/pausa estourados: <b>${t.estouros}</b> · Faltas: <b>${t.faltas}</b> · * batida corrigida</div>
  <div class="ass"><div>${esc(nome)}</div><div>VORA · Suporte</div></div></body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);   // o imprimir é chamado daqui: a página impressa não roda script próprio
}

/* ---------- alerta claro de batida registrada: tela cheia + som + vibração ---------- */
function bip() {
  try {
    const c = new (window.AudioContext || window.webkitAudioContext)();
    [[880, 0], [1320, 0.18]].forEach(([f, t]) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, c.currentTime + t); g.gain.exponentialRampToValueAtTime(0.5, c.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t + 0.28);
      o.connect(g).connect(c.destination); o.start(c.currentTime + t); o.stop(c.currentTime + t + 0.3); });
  } catch { /* sem áudio */ }
  try { navigator.vibrate?.([120, 60, 120]); } catch { /* ok */ }
}
function confirmacaoTela(tipo, hora) {
  bip();
  const d = document.createElement('div'); d.id = 'pontook'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-live', 'assertive');
  d.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(18,120,70,.96);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;cursor:pointer';
  d.innerHTML = `<svg width="110" height="110" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7 12.5l3.2 3.2L17 9"/></svg>
    <div style="font-size:34px;font-weight:700;margin-top:14px">Ponto registrado</div><div style="font-size:22px;margin-top:6px">${esc(nomeTipo(tipo))} às <b>${hSP(hora)}</b></div>
    <div style="font-size:15px;opacity:.85;margin-top:18px">${new Date(hora).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'America/Sao_Paulo' })}</div>
    <button class="btn" style="margin-top:26px;background:#fff;color:#126e46;font-weight:700">Ok, entendi</button>`;
  document.body.appendChild(d);
  const fechar = () => d.remove(); d.addEventListener('click', fechar); setTimeout(fechar, 8000);
}

/* ---------- relógio do servidor ---------- */
let DESVIO = 0, RELOGIO = null;
async function sincronizar() { const t0 = Date.now(); const { data } = await sb.rpc('agora'); if (data) DESVIO = new Date(data).getTime() - (t0 + Date.now()) / 2; }
const agoraSrv = () => new Date(Date.now() + DESVIO);
function ligarRelogio() {
  clearInterval(RELOGIO);
  RELOGIO = setInterval(() => { const el = $('#prel'); if (!el) return clearInterval(RELOGIO); el.textContent = agoraSrv().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' }); }, 1000);
}

/* =====================================================================================
   MEU PONTO
   ===================================================================================== */
let MEU = null;
export async function paginaMeuPonto(ctx) {
  if (!(await pontoAtivo())) return '<div class="top"><div><h1>Meu ponto</h1></div></div><div class="card"><div class="empty">O ponto ainda não está ativo.</div></div>';
  const pid = ctx.perfil.id, mes = UIm.mes || mesAtual(), ini = `${mes}-01`, fim = fimMes(mes), hoje = today();
  await sincronizar().catch(() => {});
  const cfg = await config();
  let D, sol, med;
  try {
    [D, sol, med] = await Promise.all([carregar(ini, fim, pid),
      sb.from('ponto_solicitacoes').select('*').eq('perfil_id', pid).order('criado_em', { ascending: false }).limit(20),
      sb.from('ponto_medidas').select('*').eq('perfil_id', pid).order('criado_em', { ascending: false }).limit(10)]);
  } catch (e) { return `<div class="card">Não foi possível carregar o ponto: ${esc(e.message)}</div>`; }
  // hoje (pode estar fora do mês escolhido)
  const hojeB = {}; let bh = D.BAT.filter((b) => b.dia === hoje);
  if (!bh.length && (hoje < ini || hoje > fim)) { const { data } = await sb.from('ponto_batidas').select('perfil_id, dia, tipo, hora, origem').eq('perfil_id', pid).eq('dia', hoje); bh = data || []; }
  for (const b of bh) hojeB[b.tipo] = b;
  const opc = SEM_PAUSA.has(ctx.perfil.perfil), pulou = opc && await pulouPausa(pid, hoje);
  const ordem = tiposDoDia(hoje).map(([k]) => k).filter((k) => !(pulou && k.startsWith('pausa') && !hojeB[k])), ult = Math.max(-1, ...Object.keys(hojeB).map((k) => ordem.indexOf(k)));
  const restantes = ordem.slice(ult + 1), prox = restantes[0];
  MEU = { pid, cfg, mes, hojeB, restantes };
  const P = analisarPeriodo(pid, ini, fim, D.BAT, D.J, D.EXP, cfg, { agenteId: ctx.perfil.agente_id, perfil: ctx.perfil.perfil });
  // acumulado do banco desde a primeira batida
  let acum = null;
  try {
    const { data: pri } = await sb.from('ponto_batidas').select('dia').eq('perfil_id', pid).order('dia').limit(1);
    if (pri?.[0]) { const A = await carregar(pri[0].dia, hoje, pid); acum = analisarPeriodo(pid, pri[0].dia, hoje, A.BAT, A.J, A.EXP, cfg, { agenteId: ctx.perfil.agente_id, perfil: ctx.perfil.perfil }).tot.saldo; }
  } catch { /* sem acumulado */ }
  const domingo = dow(hoje) === 0;
  const naoTirou = (k) => opc && k.startsWith('pausa') && !hojeB[k] && (pulou || !!hojeB.saida);
  const hd = horariosDoDia(hoje, cfg);
  const slots = tiposDoDia(hoje).map(([k, n]) => { const b = hojeB[k]; return `<div class="pps ${b ? 'ok' : k === prox ? 'nx' : ''}"${naoTirou(k) ? ' style="opacity:.55"' : ''}><span class="sm mut">${n}</span><b>${b ? hSP(b.hora) : hd[k]}</b><small>${b ? (b.origem !== 'batida' ? 'corrigida' : 'registrada') : naoTirou(k) ? 'não tirou' : k === prox ? (opc && k.startsWith('pausa') ? 'próxima · opcional' : 'próxima') : opc && k.startsWith('pausa') ? 'opcional' : 'prevista'}</small></div>`; }).join('');
  const botao = domingo ? '<p class="mut">Domingo não tem expediente.</p>' : !prox ? '<p><span class="tag ok">Todas as batidas de hoje registradas</span></p>'
    : `<button class="btn p" id="ppbater" style="font-size:20px;padding:16px 28px;min-width:16em">Bater ponto · ${esc(nomeTipo(prox))}</button>
       ${opc && prox === 'pausa_saida' ? '<div style="margin-top:10px"><button class="btn" id="pppausa">Pular pausa de 10 min</button></div>' : ''}
       ${restantes.length > 1 ? '<div style="margin-top:10px"><button class="lnk sm" id="pppulei">Pulei uma batida</button></div>' : ''}`;
  const top = `<div class="top"><div><h1>Meu ponto</h1><div class="sub">Expediente ${cfg.entrada}–${cfg.saida} · almoço ${cfg.almoco_saida}–${cfg.almoco_volta} · pausa ${cfg.pausa_saida}–${cfg.pausa_volta} · sábado ${cfg.entrada_sabado || '09:00'}–${cfg.saida_sabado || '14:00'} com ${cfg.almoco_sabado_min ?? 30} min de almoço</div></div></div>`;
  const hojeCard = `<div class="card mb" style="text-align:center"><div class="sm mut">${new Date(hoje + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: '2-digit' })}</div>
    <div id="prel" style="font-size:44px;font-weight:700;letter-spacing:1px;margin:4px 0 14px;font-variant-numeric:tabular-nums">${agoraSrv().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</div>
    <div class="ppslots">${slots}</div><div style="margin-top:18px">${botao}</div>
    <p class="sm mut" style="margin-top:12px">Cada batida só pode ser registrada uma vez, com a hora do sistema. Se registrar errado, peça a correção no espelho abaixo.</p></div>`;
  const pend = (sol.data || []).filter((s) => s.status === 'pendente');
  const solCard = (sol.data || []).length ? `<div class="card mb"><h2>Minhas correções</h2><div class="list">${(sol.data || []).map((s) => `<div class="li"><div class="tx"><b class="sm">${curta(s.dia)} · ${esc(nomeTipo(s.tipo))} para ${String(s.hora).slice(0, 5)}</b> <span class="tag ${s.status === 'aprovada' ? 'ok' : s.status === 'recusada' ? 'co' : 'yl'}">${s.status}</span><div class="sm mut">${esc(s.motivo)}${s.resposta ? ` · resposta: ${esc(s.resposta)}` : ''}</div></div></div>`).join('')}</div></div>` : '';
  const { data: meusAtr } = await sb.from('ponto_atrasos').select('*').eq('perfil_id', pid).gte('dia', ini).lte('dia', fim).order('dia').then((r) => r, () => ({ data: [] }));
  const atrCard = (meusAtr || []).filter((x) => x.status !== 'justificada' && x.status !== 'pendente').length ? `<div class="card mb"><h2>Atrasos no mês</h2><div class="list">${meusAtr.filter((x) => x.status !== 'justificada' && x.status !== 'pendente').map((x) => `<div class="li"><span class="dot"></span><div class="tx"><b class="sm">${x.tipo === 'advertencia' ? 'Advertência' : 'Multa'} · ${x.ordem}º atraso</b><div class="sm mut">${curta(x.dia)} · ${x.minutos} min de atraso</div></div>${x.tipo === 'multa' && x.valor ? `<span class="tag co">− R$ ${(+x.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>` : ''}</div>`).join('')}</div><p class="sm mut" style="margin:8px 0 0">O 2º atraso do mês gera advertência; do 3º em diante, multa descontada no salário.</p></div>` : '';
  const medCard = (med.data || []).length ? `<div class="card mb"><h2>Medidas do ponto</h2><div class="list">${(med.data || []).filter((m) => m.medida !== 'Sem medida').map((m) => `<div class="li"><div class="tx"><b class="sm">${esc(m.medida)} · ${esc(m.motivo)}</b><div class="sm mut">${nomeMes(String(m.mes).slice(0, 7))}${m.obs ? ' · ' + esc(m.obs) : ''}</div></div></div>`).join('') || '<p class="sm mut">Nenhuma.</p>'}</div></div>` : '';
  const selMes = `<select id="ppmes">${meses().map((m) => `<option value="${m}" ${m === mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select>`;
  setTimeout(ligarRelogio, 0);
  return `${top}${hojeCard}${pend.length ? `<div class="mcfg"><div><span class="dot"></span><span><b>${pl(pend.length, 'correção aguardando', 'correções aguardando')} o suporte</b></span></div></div>` : ''}
    <div class="card mb"><div class="row mb" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">Espelho de ponto</h2><span class="sp"></span>${selMes}<button class="btn s" id="ppimp">Imprimir</button></div>
    ${kpisEspelho(P.tot, cfg, acum)}${tabelaEspelho(P, { corrigir: true })}</div>${solCard}${atrCard}${medCard}`;
}

function confirmarBatida(tipo, render) {
  modal(`<h2>${esc(nomeTipo(tipo))}</h2><p>Registrar agora, às <b id="pphc">${agoraSrv().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}</b>?</p>
    <p class="sm mut">Depois de registrada, essa batida não pode ser feita de novo. Se estiver errada, você pede a correção ao suporte.</p>
    <div class="foot"><button class="btn" data-close>Cancelar</button><button class="btn p" id="ppok">Registrar ${esc(nomeTipo(tipo).toLowerCase())}</button></div>`);
  $('#ppok').onclick = async (ev) => {
    ev.target.disabled = true;
    const { data, error } = await sb.rpc('bater_ponto', { p_tipo: tipo });
    closeM();
    if (error) { toast(error.message); return render(); }
    confirmacaoTela(tipo, data || new Date().toISOString()); render();
  };
}

function formCorrecao(dia, render) {
  const B = MEU?.hojeB && dia === today() ? MEU.hojeB : null;
  modal(`<h2>Pedir correção · ${curta(dia)}</h2><form class="form" id="fpc">
    <label class="f">Qual batida<select id="pct" required><option value="">Escolha</option>${TIPOS.map(([k, n]) => `<option value="${k}">${n}${B?.[k] ? ` (registrada ${hSP(B[k].hora)})` : ''}</option>`).join('')}</select></label>
    <label class="f">Hora certa<input type="time" id="pch" required></label>
    <label class="f">Motivo<textarea id="pcm" rows="2" required maxlength="400" placeholder="Ex.: bati a saída no lugar da pausa"></textarea></label>
    <div class="err" id="pcerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar ao suporte</button></div></form>`);
  $('#fpc').onsubmit = async (ev) => {
    ev.preventDefault();
    const o = { perfil_id: MEU.pid, dia, tipo: $('#pct').value, hora: $('#pch').value, motivo: $('#pcm').value.trim() };
    if (!o.tipo || !o.hora || !o.motivo) return ($('#pcerr').textContent = 'Preencha a batida, a hora e o motivo.');
    const { error } = await sb.from('ponto_solicitacoes').insert(o);
    if (error) return ($('#pcerr').textContent = error.message);
    closeM(); toast('Pedido enviado ao suporte.'); render();
  };
}

export function acoesMeuPonto(e, ctx, render) {
  if (ctx.rota !== 'ponto') return;
  if (e.type === 'change' && e.target.id === 'ppmes') { UIm.mes = e.target.value; return render(); }
  if (e.type !== 'click') return;
  if (e.target.closest('#ppbater')) return confirmarBatida(MEU.restantes[0], render);
  if (e.target.closest('#pppausa')) return sb.from('ponto_pausa_pulada').insert({ perfil_id: MEU.pid, dia: today() }).then(({ error }) => { if (error && error.code !== '23505') return toast(error.message); toast('Pausa pulada: a próxima batida é a saída.'); render(); });
  if (e.target.closest('#pppulei')) {
    modal(`<h2>Qual batida você vai registrar?</h2><p class="sm mut">As batidas puladas ficam sem registro. Peça a correção delas depois.</p>
      <div class="list">${MEU.restantes.map((k) => `<button class="btn" style="width:100%;margin:4px 0" data-pptipo="${k}">${esc(nomeTipo(k))}</button>`).join('')}</div>`);
    document.querySelectorAll('[data-pptipo]').forEach((b) => (b.onclick = () => { closeM(); confirmarBatida(b.dataset.pptipo, render); }));
    return;
  }
  const c = e.target.closest('[data-ppcorr]'); if (c) return formCorrecao(c.dataset.ppcorr, render);
  if (e.target.closest('#ppimp')) {
    const mes = UIm.mes || mesAtual();
    return carregar(`${mes}-01`, fimMes(mes), MEU.pid).then((D) => imprimirEspelho(ctx.perfil.nome, mes, analisarPeriodo(MEU.pid, `${mes}-01`, fimMes(mes), D.BAT, D.J, D.EXP, MEU.cfg, { agenteId: ctx.perfil.agente_id, perfil: ctx.perfil.perfil }), MEU.cfg));
  }
}

/* =====================================================================================
   PONTO (gestão: suporte gerencia, diretoria acompanha)
   ===================================================================================== */
let G = null;
export async function paginaPonto(ctx) {
  const ativo = await pontoAtivo(), souSto = ctx.perfil.perfil === 'admin';
  if (!ativo && souSto) return paginaPrePonto(ctx);
  // ponto ainda não ativado: head, diretoria e suporte já acompanham, decidem correções e o head ajusta as batidas da equipe
  const pre = !ativo;
  const gere = ['suporte', 'admin'].includes(ctx.perfil.perfil), mes = UI.mes || mesAtual(), ini = `${mes}-01`, fim = fimMes(mes), hoje = today();
  const cfg = await config();
  let D, ps, sol, med, atr;
  try {
    [D, ps, sol, med, atr] = await Promise.all([carregar(ini, fim < hoje ? (mes === mesAtual() ? hoje : fim) : fim),
      sb.rpc('ponto_pessoas'), sb.from('ponto_solicitacoes').select('*').order('criado_em', { ascending: false }).limit(200),
      sb.from('ponto_medidas').select('*').eq('mes', ini).order('criado_em', { ascending: false }),
      sb.from('ponto_atrasos').select('*').gte('dia', ini).lte('dia', fim).order('dia', { ascending: false }).then((r) => r, () => ({ data: [] }))]);
    const er = [ps, sol, med].find((r) => r.error)?.error; if (er) throw er;
  } catch (e) { return `<div class="card">Não foi possível carregar o ponto: ${esc(e.message)}</div>`; }
  const P = ps.data || [], nome = (id) => P.find((p) => p.id === id)?.nome || '—';
  const AN = Object.fromEntries(P.map((p) => [p.id, analisarPeriodo(p.id, ini, fim, D.BAT, D.J, D.EXP, cfg, { agenteId: p.agente_id, semConta: p.conta === false, perfil: p.perfil })]));
  // head: só a própria equipe; lança/corrige batidas e decide correções, sem justificativas nem medidas
  G = { gere, just: gere || ctx.perfil.perfil === 'lider', ajusta: gere || ctx.perfil.perfil === 'lider', cfg, mes, ini, fim, P, D, AN, ctx, MED: med.data || [], SOL: sol.data || [], ATR: atr?.data || [] };
  const pendentes = G.SOL.filter((s) => s.status === 'pendente');
  const alertas = calcularAlertas();
  const abas0 = [['hoje', 'Hoje'], ['alertas', `Alertas${alertas.length ? ` (${alertas.length})` : ''}`], ['correcoes', `Correções${pendentes.length ? ` (${pendentes.length})` : ''}`], ['justificativas', 'Justificativas'], ...(gere || ctx.perfil.perfil === 'lider' ? [['multas', `${gere ? 'Advertências e multas' : 'Advertências'}${G.ATR.filter(decidoEu).length ? ` (${G.ATR.filter(decidoEu).length})` : ''}`]] : []), ['espelho', 'Espelho'], ['banco', 'Banco de horas']];
  const abas = pre ? abas0.filter(([k]) => ['hoje', 'correcoes', 'espelho', 'banco'].includes(k)) : abas0;
  if (pre && !abas.some(([k]) => k === UI.aba)) UI.aba = 'correcoes';
  const top = `<div class="top"><div><h1>Ponto</h1><div class="sub">${gere ? 'Presença, atrasos, faltas, correções e justificativas.' : ctx.perfil.perfil === 'lider' ? 'Ponto da sua equipe: ajuste batidas e decida as correções pedidas.' : 'Acompanhamento da presença.'} · ${nomeMes(mes)}</div></div>
    <div class="ctrls">${gere ? '<button class="btn s" id="pgescala">Escala do sábado</button>' : ''}${souSto ? '<button class="btn s" id="pgdesativar" title="Para de contar faltas, atrasos e alertas">Desativar ponto</button>' : ''}<select id="pgmes">${meses().map((m) => `<option value="${m}" ${m === mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>
    <div class="segm mb" style="flex-wrap:wrap">${abas.map(([k, n]) => `<button data-pga="${k}" class="${UI.aba === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  if (!P.length) return top + '<div class="card"><div class="empty">Nenhum agente, closer, suporte ou TI ativo.</div></div>';
  const aviso = pre ? '<div class="note sm mb">O ponto ainda não foi ativado: faltas, atrasos e alertas não contam. Já dá para acompanhar as batidas, decidir as correções pedidas e ajustar o ponto.</div>' : '';
  const corpo = { hoje: abaHoje, alertas: () => abaAlertas(alertas), correcoes: abaCorrecoes, justificativas: abaJustificativas, multas: abaMultas, espelho: abaEspelho, banco: abaBanco }[UI.aba] || abaHoje;
  return top + aviso + corpo();
}

function calcularAlertas() {
  const { P, AN, MED, cfg, SOL } = G, out = [];
  const maxQtd = (pid, motivo) => Math.max(0, ...MED.filter((m) => m.perfil_id === pid && m.motivo === motivo).map((m) => m.qtd));
  for (const p of P) {
    const t = AN[p.id].tot;
    if (false && t.atrasos > cfg.tolerancia_atrasos && t.atrasos > maxQtd(p.id, 'Atrasos na entrada'))   // atrasos: advertência e multa automáticas (aba Multas de atraso) out.push({ p, motivo: 'Atrasos na entrada', qtd: t.atrasos, cor: 'co', tx: `${t.atrasos}º atraso na entrada no mês (${cfg.tolerancia_atrasos} tolerados, ${t.minAtraso} min no total). Advertir ou multar.` });
    if (t.estouros > cfg.tolerancia_pausas && t.estouros > maxQtd(p.id, 'Almoço ou pausa estourados')) out.push({ p, motivo: 'Almoço ou pausa estourados', qtd: t.estouros, cor: 'yl', tx: `Estourou o almoço ou a pausa ${t.estouros} vezes no mês (${cfg.tolerancia_pausas} toleradas).` });
    if (t.faltas && t.faltas > maxQtd(p.id, 'Faltas')) { const dias = AN[p.id].dias.filter((d) => d.falta).map((d) => curta(d.dia).slice(0, 5)); out.push({ p, diasFalta: AN[p.id].dias.filter((d) => d.falta).map((d) => d.dia), motivo: 'Faltas', qtd: t.faltas, cor: 'co', tx: `${pl(t.faltas, 'falta', 'faltas')} sem justificativa: ${dias.join(', ')}. Lance atestado ou justificativa, ou registre a medida.`, just: true }); }
    const inc = AN[p.id].dias.filter((d) => d.incompleto && !d.falta);
    if (inc.length) out.push({ p, info: true, cor: '', tx: `Ponto incompleto em ${inc.map((d) => curta(d.dia).slice(0, 5)).join(', ')}.`, inc: inc.map((d) => d.dia) });
  }
  const pend = SOL.filter((s) => s.status === 'pendente'); if (pend.length) out.unshift({ corr: true, cor: 'yl', tx: `${pl(pend.length, 'pedido de correção aguardando', 'pedidos de correção aguardando')} decisão.` });
  return out;
}

const pessoaCel = (p) => `<b>${esc(p.nome)}</b><div class="sm mut">${esc(p.equipe || '')}${p.perfil !== 'agente' ? ' · ' + ({ closer: 'Closer', suporte: 'Suporte', ti: 'TI' }[p.perfil] || '') : ''}${p.conta === false ? ' · sem login' : ''}</div>`;

function abaHoje() {
  const { D, cfg } = G, P = G.P.filter((p) => p.conta !== false), hoje = today(), exp = D.EXP.has(hoje) || dow(hoje) !== 0;
  if (!P.length) return '<div class="card"><div class="empty">Ninguém bate ponto pelo sistema ainda. Atestados, faltas e férias podem ser lançados em Justificativas.</div></div>';
  const rows = P.map((p) => {
    const B = {}; D.BAT.filter((b) => b.perfil_id === p.id && b.dia === hoje).forEach((b) => (B[b.tipo] = b));
    const r = analisarDia(hoje, B, justDe(D.J, p.id, hoje, p.agente_id), exp, cfg, hoje, p.perfil) || { st: '—', cls: '' };
    return `<tr${r.atraso ? ' class="patrl"' : ''}><td>${pessoaCel(p)}</td>${TIPOS.map(([k]) => `<td class="n${k === 'entrada' && r.atraso ? ' patr' : ''}">${B[k] ? hSP(B[k].hora) : '<span class="mut">—</span>'}</td>`).join('')}<td><span class="tag ${r.atraso && !r.incompleto ? 'atr' : r.cls}">${esc(r.st)}</span>${r.atraso ? ` <span class="sm patr">${r.atraso} min</span>` : ''}</td>
      ${G.ajusta ? `<td><button class="btn s" data-pglanc="${p.id}|${hoje}">Lançar</button></td>` : ''}</tr>`;
  }).join('');
  const nB = new Set(D.BAT.filter((b) => b.dia === hoje).map((b) => b.perfil_id)).size;
  return `<div class="card"><div class="row mb"><h2 style="margin:0">Hoje · ${curta(hoje)}</h2><span class="sp"></span><span class="sm mut">${nB} de ${P.length} com batida</span></div>
    <div class="scroll"><table class="t fut"><thead><tr><th>Pessoa</th>${TIPOS.map(([k]) => `<th class="n">${CURTO[k]}</th>`).join('')}<th>Situação</th>${G.ajusta ? '<th></th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="sm mut">Previsto: ${TIPOS.map(([k]) => cfg[k]).join(' · ')}. Se ninguém bater ponto num dia, ele não conta como expediente.</p></div>`;
}

function abaAlertas(alertas) {
  if (!alertas.length) return '<div class="card"><div class="empty">Nenhum alerta no mês.</div></div>';
  return `<div class="list">${alertas.map((a, i) => `<div class="card"><div class="row" style="gap:12px;flex-wrap:wrap;align-items:flex-start">
    <span class="tag ${a.cor}">${a.corr ? 'Correções' : a.info ? 'Incompleto' : esc(a.motivo)}</span><div style="flex:1;min-width:16em">${a.p ? `<b>${esc(a.p.nome)}</b> · ` : ''}${esc(a.tx)}</div>
    <div class="row" style="gap:6px;flex-wrap:wrap">${!G.ajusta ? '' : a.corr ? '<button class="btn s" data-pga="correcoes">Ver pedidos</button>'
      : a.info ? a.inc.map((d) => `<button class="btn s" data-pglanc="${a.p.id}|${d}">Lançar ${curta(d).slice(0, 5)}</button>`).join('')
      : !G.just ? '' : `${a.just ? `<button class="btn s" data-pgjust="${a.p.id}" data-pgdias="${(a.diasFalta || []).join(',')}">Justificar</button>` : ''}${G.gere ? `<button class="btn s" data-pgmed="${i}|Advertência">Advertir</button><button class="btn s" data-pgmed="${i}|Multa">Multar</button><button class="btn s" data-pgmed="${i}|Sem medida">Sem medida</button>` : ''}`}</div></div></div>`).join('')}</div>
    ${G.MED.length ? `<div class="card" style="margin-top:12px"><h2>Medidas do mês</h2><div class="list">${G.MED.map((m) => `<div class="li"><div class="tx"><b class="sm">${esc(G.P.find((p) => p.id === m.perfil_id)?.nome || '')} · ${esc(m.medida)}${m.valor ? ' de R$ ' + (+m.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}</b><div class="sm mut">${esc(m.motivo)} (${m.qtd})${m.obs ? ' · ' + esc(m.obs) : ''} · ${esc(m.por || '')}</div></div></div>`).join('')}</div></div>` : ''}`;
}

function abaCorrecoes() {
  // o suporte e o head decidem também os próprios pedidos (fica registrado quem decidiu); os demais, nunca o próprio
  const { SOL, P } = G, nome = (id) => P.find((p) => p.id === id)?.nome || '—', eu = G.ctx.perfil.id, podeDir = G.ctx.perfil.perfil === 'diretoria';
  const pend = SOL.filter((s) => s.status === 'pendente'), hist = SOL.filter((s) => s.status !== 'pendente').slice(0, 40);
  const item = (s) => `<div class="li"><div class="tx"><b class="sm">${esc(nome(s.perfil_id))} · ${curta(s.dia)} · ${esc(nomeTipo(s.tipo))} para ${String(s.hora).slice(0, 5)}</b>
    ${s.status !== 'pendente' ? ` <span class="tag ${s.status === 'aprovada' ? 'ok' : 'co'}">${s.status}</span>` : ''}<div class="sm mut">${esc(s.motivo)}${s.resposta ? ` · resposta: ${esc(s.resposta)}` : ''}${s.decidido_nome ? ` · ${esc(s.decidido_nome)}` : ''}</div></div>
    ${s.status === 'pendente' && (G.ajusta || podeDir) ? (s.perfil_id === eu && !['suporte', 'lider'].includes(G.ctx.perfil.perfil) ? '<span class="sm mut">outra pessoa decide</span>' : `<div class="ac row" style="gap:6px"><button class="btn s" data-pgdec="${s.id}|1">Aprovar</button><button class="btn s" data-pgdec="${s.id}|0">Recusar</button></div>`) : ''}</div>`;
  return `<div class="card mb"><h2>Aguardando decisão</h2>${pend.length ? `<div class="list">${pend.map(item).join('')}</div>` : '<div class="empty">Nenhum pedido pendente.</div>'}</div>
    <div class="card"><h2>Decididos</h2>${hist.length ? `<div class="list">${hist.map(item).join('')}</div>` : '<p class="sm mut">Nenhum ainda.</p>'}</div>`;
}

/* multas de atraso: geradas sozinhas a partir do 3º atraso do mês (o 2º gera advertência automática) */
// pendências que eu decido: advertência (suporte, STO ou head da equipe; não a própria) e multa (só suporte e STO)
const decidoEu = (x) => x.status === 'pendente' && (x.tipo === 'advertencia' ? x.perfil_id !== G.ctx.perfil.id || G.ctx.perfil.perfil === 'admin' : G.gere);
function abaMultas() {
  const { ATR, P, cfg, gere } = G, nome = (id) => P.find((p) => p.id === id)?.nome || '—', eu = G.ctx.perfil;
  const pendAdv = ATR.filter((x) => x.tipo === 'advertencia' && x.status === 'pendente');
  const pend = gere ? ATR.filter((x) => x.tipo === 'multa' && x.status === 'pendente') : [], dec = ATR.filter((x) => x.status !== 'pendente' && (gere || x.tipo === 'advertencia'));
  const podeAdv = (x) => x.perfil_id !== eu.id || eu.perfil === 'admin';
  const v = (x) => x.valor != null ? 'R$ ' + (+x.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '<span class="mut">valor a definir</span>';
  const st = { enviada: ['advertência aplicada', 'yl'], aprovada: ['multa aprovada', 'co'], justificada: ['justificada', 'ln'] };
  const advCard = `<div class="card mb"><h2>Advertências para decidir</h2><p class="sm mut" style="margin-top:0">O 2º atraso do mês fica aqui até alguém decidir: aplique (vira ocorrência e a pessoa é avisada) ou justifique (não aplica). ${gere ? 'O head da equipe também pode decidir.' : 'O suporte também pode decidir.'}</p>
    ${pendAdv.length ? `<div class="list">${pendAdv.map((x) => `<div class="li"><span class="dot"></span><div class="tx"><b class="sm">${esc(nome(x.perfil_id))} · 2º atraso</b><div class="sm mut">${curta(x.dia)} · ${x.minutos} min de atraso</div></div>${podeAdv(x) ? `<button class="btn s p" data-paok="${x.id}">Aplicar</button><button class="btn s" data-pajus="${x.id}">Justificar</button>` : '<span class="sm mut">outra pessoa decide</span>'}</div>`).join('')}</div>` : '<div class="empty">Nenhuma advertência para decidir.</div>'}</div>`;
  if (!gere) return advCard + decididas();
  function decididas() { return dec.length ? `<div class="card"><h2>Decididas no mês</h2><div class="list">${dec.map((x) => `<div class="li"><div class="tx"><b class="sm">${esc(nome(x.perfil_id))} · ${x.ordem}º atraso · ${curta(x.dia)}</b><div class="sm mut">${x.minutos} min${x.motivo ? ' · ' + esc(x.motivo) : ''}</div></div>${x.status === 'aprovada' ? `<b>${v(x)}</b>` : ''}<span class="tag ${st[x.status][1]}">${st[x.status][0]}</span>${x.tipo === 'advertencia' && x.status === 'enviada' && podeAdv(x) ? `<button class="btn s" data-pajus="${x.id}" title="Retira a advertência e apaga a ocorrência">Justificar e apagar</button>` : ''}</div>`).join('')}</div></div>` : ''; }
  return advCard + `<div class="card mb"><div class="row mb" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">Multas de atraso para decidir</h2><span class="sp"></span>
      <div class="row" style="gap:6px"><label class="sm" for="pmvv">Valor padrão (R$)</label><input id="pmvv" inputmode="decimal" style="width:90px" value="${cfg.multa_atraso != null ? String(cfg.multa_atraso).replace('.', ',') : ''}" placeholder="0,00"><button type="button" class="btn s" id="pmvs">Salvar</button></div></div>
    <p class="sm mut" style="margin-top:0">Do 3º atraso do mês em diante, a multa aparece aqui: aprove (vai para a folha) ou justifique (exceção à regra). Dia com justificativa (atestado, folga…) não conta.</p>
    ${pend.length ? `<div class="list">${pend.map((x) => `<div class="li"><span class="dot"></span><div class="tx"><b class="sm">${esc(nome(x.perfil_id))} · ${x.ordem}º atraso</b><div class="sm mut">${curta(x.dia)} · ${x.minutos} min de atraso</div></div>
      <b>${v(x)}</b><button class="btn s p" data-pmok="${x.id}">Aprovar</button><button class="btn s" data-pmjus="${x.id}">Justificar</button></div>`).join('')}</div>` : '<div class="empty">Nenhuma multa de atraso para decidir.</div>'}</div>
    ${decididas()}`;
}
function formAdv(x, render, aplicar) {
  const nome = G.P.find((p) => p.id === x.perfil_id)?.nome || '', ja = x.status === 'enviada';
  modal(`<h2>${aplicar ? 'Aplicar advertência' : ja ? 'Justificar e apagar advertência' : 'Justificar atraso'} · ${esc(nome)}</h2><p class="sm">2º atraso no mês · ${curta(x.dia)} · ${x.minutos} min</p><form class="form" id="fpad">
    ${aplicar ? '<p class="sm mut">Vira ocorrência administrativa (advertência escrita) e a pessoa é avisada.</p>' : `<label class="f">Por que não aplicar? (exceção)<input id="padm" maxlength="200" required></label>${ja ? '<p class="sm mut">A ocorrência é apagada e a pessoa é avisada de que a advertência foi retirada.</p>' : ''}`}
    <div class="err" id="paderr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${aplicar ? 'Aplicar' : 'Justificar'}</button></div></form>`);
  $('#fpad').onsubmit = async (ev) => {
    ev.preventDefault(); const b = ev.submitter; if (b) b.disabled = true;
    const { error } = await sb.rpc('decidir_advertencia_atraso', { p_id: x.id, p_aplicar: aplicar, p_motivo: aplicar ? null : $('#padm').value.trim() });
    if (error) { if (b) b.disabled = false; return ($('#paderr').textContent = error.message); }
    closeM(); toast(aplicar ? 'Advertência aplicada.' : ja ? 'Advertência retirada.' : 'Atraso justificado.'); render();
  };
}
function formMulta(x, render, aprovar) {
  const nome = G.P.find((p) => p.id === x.perfil_id)?.nome || '';
  modal(`<h2>${aprovar ? 'Aprovar multa' : 'Justificar atraso'} · ${esc(nome)}</h2><p class="sm">${x.ordem}º atraso no mês · ${curta(x.dia)} · ${x.minutos} min</p><form class="form" id="fpmu">
    ${aprovar ? `<label class="f">Valor da multa (R$)<input id="pmuv" inputmode="decimal" required value="${x.valor != null ? String(x.valor).replace('.', ',') : ''}" placeholder="0,00"><small class="mut">Descontado no salário do mês do atraso.</small></label>` : ''}
    <label class="f">${aprovar ? 'Observação (opcional)' : 'Por que não multar? (exceção)'}<input id="pmum" maxlength="200" ${aprovar ? '' : 'required'}></label>
    <div class="err" id="pmuerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${aprovar ? 'Aprovar e enviar para a folha' : 'Justificar'}</button></div></form>`);
  $('#fpmu').onsubmit = async (ev) => {
    ev.preventDefault();
    const val = aprovar ? +String($('#pmuv').value).replace(/\./g, '').replace(',', '.') : null;
    if (aprovar && !(val > 0)) return ($('#pmuerr').textContent = 'Informe o valor.');
    const { error } = await sb.rpc('decidir_multa_atraso', { p_id: x.id, p_aprovar: aprovar, p_valor: val, p_motivo: $('#pmum').value.trim() || null });
    if (error) return ($('#pmuerr').textContent = error.message);
    closeM(); toast(aprovar ? 'Multa aprovada: vai para a folha.' : 'Atraso justificado.'); render();
  };
}

function abaJustificativas() {
  const { D, P } = G;
  return `<div class="card"><div class="row mb"><h2 style="margin:0">Justificativas do mês</h2><span class="sp"></span>${G.just ? '<button class="btn p" data-pgjust="">Nova justificativa</button>' : ''}</div>
    ${D.J.length ? `<div class="list">${D.J.map((j) => `<div class="li"><div class="tx"><b class="sm">${j.perfil_id ? esc(P.find((p) => p.id === j.perfil_id)?.nome || '—') : j.agente_id ? esc(P.find((p) => p.agente_id === j.agente_id)?.nome || '—') : 'Todos'} · ${esc(j.tipo)}</b>
      <div class="sm mut">${curta(j.inicio)}${j.fim !== j.inicio ? ' a ' + curta(j.fim) : ''}${j.obs ? ' · ' + esc(j.obs) : ''}${j.por ? ' · ' + esc(j.por) : ''}</div></div>${j.anexo && VE_AT(G.ctx) ? `<button class="btn s" data-atest="${esc(j.anexo)}">Ver atestado</button>` : ''}${G.just ? `<button class="btn s" data-pgjdel="${j.id}">Excluir</button>` : ''}</div>`).join('')}</div>` : '<div class="empty">Nenhuma justificativa no mês.</div>'}
    <p class="sm mut">Atestado, férias, folga, feriado e afastamento abonam o dia. "Falta" registra a falta, mesmo de quem ainda não bate ponto pelo sistema (marcados como "sem login"). Férias e afastamento também tiram o agente dos alertas de resultado.</p></div>`;
}

function abaEspelho() {
  const { P, AN, cfg } = G; if (!UI.pessoa || !P.some((p) => p.id === UI.pessoa)) UI.pessoa = P[0].id;
  const p = P.find((x) => x.id === UI.pessoa), A = AN[p.id];
  return `<div class="card"><div class="row mb" style="gap:8px;flex-wrap:wrap"><select id="pgpes">${P.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select><span class="sp"></span><button class="btn s" id="pgimp">Imprimir</button></div>
    ${kpisEspelho(A.tot, cfg)}${tabelaEspelho(A)}</div>`;
}

function abaBanco() {
  const { P, AN, cfg } = G;
  return `<div class="card"><h2>Banco de horas e ocorrências · ${nomeMes(G.mes)}</h2><div class="scroll"><table class="t fut"><thead><tr><th>Pessoa</th><th class="n">Dias</th><th class="n">Trabalhado</th><th class="n">Banco do mês</th><th class="n">Atrasos</th><th class="n">Estouros</th><th class="n">Faltas</th><th class="n">Incompletos</th></tr></thead><tbody>
    ${P.map((p) => { const t = AN[p.id].tot; return `<tr class="clk" data-pgver="${p.id}"><td>${pessoaCel(p)}</td><td class="n">${t.dias}</td><td class="n">${fmtMin(t.trab)}</td><td class="n"><b>${fmtMin(t.saldo, true)}</b></td>
      <td class="n">${t.atrasos > cfg.tolerancia_atrasos ? `<span class="tag co">${t.atrasos}</span>` : t.atrasos}</td><td class="n">${t.estouros > cfg.tolerancia_pausas ? `<span class="tag yl">${t.estouros}</span>` : t.estouros}</td>
      <td class="n">${t.faltas ? `<span class="tag co">${t.faltas}</span>` : 0}</td><td class="n">${t.incompletos}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="sm mut">Banco de horas não vira hora extra: serve para negociar quando a pessoa precisar sair ou compensar. Clique numa pessoa para ver o espelho.</p></div>`;
}

/* atestado: o head (da própria equipe) e o suporte anexam; head, diretoria e suporte abrem. O funcionário não vê. */
const VE_AT = (ctx) => ['lider', 'diretoria', 'suporte'].includes(ctx?.perfil.perfil);
const ANEXA = (ctx) => ['lider', 'suporte'].includes(ctx?.perfil.perfil);
const campoAtestado = (id, ctx) => ANEXA(ctx) ? `<label class="f" id="${id}w" style="display:none">Atestado (foto ou PDF, opcional)<input type="file" id="${id}" accept="image/*,.pdf,application/pdf"><small class="mut">Só o head, a diretoria e o suporte abrem o arquivo.</small></label>` : '';
function ligarAtestado(tipoId, id) { const t = $('#' + tipoId), w = $('#' + id + 'w'); if (!t || !w) return; const f = () => (w.style.display = t.value === 'Atestado' ? '' : 'none'); t.addEventListener('change', f); f(); }
async function enviarAtestado(id, tipoId, quem) {
  const arq = $('#' + id)?.files?.[0]; if (!arq || $('#' + tipoId).value !== 'Atestado') return null;
  if (!quem) throw new Error('Escolha a pessoa do atestado.');
  if (arq.size > 10 * 1024 * 1024) throw new Error('O arquivo passa de 10 MB.');
  const path = `${quem.conta === false ? quem.agente_id : quem.id}/${crypto.randomUUID()}-${arq.name.replace(/[^\w.\-]+/g, '_')}`;
  const up = await sb.storage.from('atestados').upload(path, arq, { contentType: arq.type || 'application/octet-stream' });
  if (up.error) throw new Error('Não foi possível enviar o atestado: ' + up.error.message);
  return path;
}
async function abrirAtestado(path) {
  const { data, error } = await sb.storage.from('atestados').createSignedUrl(path, 300);
  if (error || !data?.signedUrl) return toast('Não foi possível abrir o atestado.');
  window.open(data.signedUrl, '_blank', 'noopener');
}

function formJust(pid, render, dias = []) {
  const { P } = G;
  const head = G.ctx?.perfil.perfil === 'lider';
  modal(`<h2>Nova justificativa</h2><form class="form" id="fpj">
    <label class="f">Quem<select id="pjp" ${head ? 'required' : ''}>${head ? '<option value="">Escolher</option>' : '<option value="">Todos (feriado, folga geral)</option>'}${P.map((p) => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
    <label class="f">Tipo<select id="pjt">${JUST.map((t) => `<option>${t}</option>`).join('')}</select></label>
    ${dias.length ? `<div class="f"><span>Dias da falta</span><div class="row" style="gap:12px;flex-wrap:wrap">${dias.map((d) => `<label class="row" style="gap:6px"><input type="checkbox" name="pjd" value="${d}" checked style="width:auto">${curta(d).slice(0, 5)}</label>`).join('')}</div><small class="mut">Desmarque os dias que não entram nesta justificativa.</small></div>`
      : `<div class="fr"><label class="f">De<input type="date" id="pji" required value="${today()}"></label><label class="f">Até<input type="date" id="pjf" required value="${today()}"></label></div>`}
    <label class="f">Observação<input type="text" id="pjo" maxlength="200" placeholder="Ex.: atestado de 2 dias"></label>
    ${campoAtestado('pja', G.ctx)}
    <div class="err" id="pjerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  ligarAtestado('pjt', 'pja');
  $('#fpj').onsubmit = async (ev) => {
    ev.preventDefault();
    const quem = P.find((p) => p.id === $('#pjp').value);
    const o = { perfil_id: quem && quem.conta !== false ? quem.id : null, agente_id: quem && quem.conta === false ? quem.agente_id : null, tipo: $('#pjt').value, inicio: $('#pji')?.value, fim: $('#pjf')?.value, obs: $('#pjo').value.trim() || null, por: G.ctx.perfil.nome };
    let linhas = [o];
    if (dias.length) {
      const sel = [...document.querySelectorAll('[name=pjd]:checked')].map((x) => x.value).sort();
      if (!sel.length) return ($('#pjerr').textContent = 'Marque ao menos um dia.');
      linhas = sel.map((d) => ({ ...o, inicio: d, fim: d }));
    } else if (!o.inicio || !o.fim || o.fim < o.inicio) return ($('#pjerr').textContent = 'Confira as datas.');
    let anexo = null;
    try { anexo = await enviarAtestado('pja', 'pjt', quem); } catch (e) { return ($('#pjerr').textContent = e.message); }
    if (anexo) linhas = linhas.map((x) => ({ ...x, anexo }));
    const { error } = await sb.from('ponto_justificativas').insert(linhas);
    if (error) { if (anexo) await sb.storage.from('atestados').remove([anexo]); return ($('#pjerr').textContent = error.message); }
    closeM(); toast('Justificativa registrada.'); render();
  };
}

function formMedida(a, medida, render) {
  modal(`<h2>${esc(medida)} · ${esc(a.p.nome)}</h2><p class="sm">${esc(a.tx)}</p><form class="form" id="fpm">
    ${medida === 'Multa' ? '<label class="f">Valor da multa (R$)<input type="text" inputmode="decimal" id="pmv" required placeholder="0,00"></label>' : ''}
    <label class="f">Observação<textarea id="pmo" rows="2" maxlength="400"></textarea></label>
    <div class="err" id="pmerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Registrar</button></div></form>`);
  $('#fpm').onsubmit = async (ev) => {
    ev.preventDefault();
    const v = medida === 'Multa' ? +String($('#pmv').value).replace(/\./g, '').replace(',', '.') : null;
    if (medida === 'Multa' && !(v > 0)) return ($('#pmerr').textContent = 'Informe o valor.');
    const { error } = await sb.from('ponto_medidas').insert({ perfil_id: a.p.id, mes: G.ini, motivo: a.motivo, qtd: a.qtd, medida, valor: v, obs: $('#pmo').value.trim() || null, por: G.ctx.perfil.nome });
    if (error) return ($('#pmerr').textContent = error.message);
    closeM(); toast('Medida registrada.'); render();
  };
}

function formLancar(pid, dia, render) {
  const p = G.P.find((x) => x.id === pid), B = {}; G.D.BAT.filter((b) => b.perfil_id === pid && b.dia === dia).forEach((b) => (B[b.tipo] = b));
  modal(`<h2>Lançar batida · ${esc(p?.nome || '')} · ${curta(dia)}</h2><form class="form" id="fpl">
    <label class="f">Batida<select id="plt" required>${TIPOS.map(([k, n]) => `<option value="${k}">${n}${B[k] ? ` (atual ${hSP(B[k].hora)})` : ''}</option>`).join('')}</select></label>
    <label class="f">Hora<input type="time" id="plh" required></label><label class="f">Motivo<input type="text" id="plo" required maxlength="200" placeholder="Ex.: sistema fora do ar"></label>
    <div class="err" id="plerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fpl').onsubmit = async (ev) => {
    ev.preventDefault();
    const t = $('#plt').value, h = $('#plh').value; if (!h || !$('#plo').value.trim()) return ($('#plerr').textContent = 'Informe a hora e o motivo.');
    const hora = new Date(`${dia}T${h}:00-03:00`).toISOString();
    const r = B[t] ? await sb.from('ponto_batidas').update({ hora, origem: 'suporte', hora_original: B[t].hora_original || B[t].hora, obs: $('#plo').value.trim() }).eq('perfil_id', pid).eq('dia', dia).eq('tipo', t)
      : await sb.from('ponto_batidas').insert({ perfil_id: pid, dia, tipo: t, hora, origem: 'suporte', obs: $('#plo').value.trim() });
    if (r.error) return ($('#plerr').textContent = r.error.message);
    closeM(); toast('Batida lançada.'); render();
  };
}

export function acoesPonto(e, ctx, render) {
  if (e.type === 'click' && e.target.closest('#pgativar')) return ligarPonto(true, render);
  if (e.type === 'click' && e.target.closest('#pgescala')) return formEscala(render);
  if (e.type === 'click' && e.target.closest('#pgdesativar')) return ligarPonto(false, render);
  if (ctx.rota !== 'pontogestao') return;
  if (!ctx.pontoAtivo && ctx.perfil.perfil === 'admin') return acoesPrePonto(e, render);
  if (e.type === 'change' && e.target.id === 'pgmes') { UI.mes = e.target.value; return render(); }
  if (e.type === 'change' && e.target.id === 'pgpes') { UI.pessoa = e.target.value; return render(); }
  if (e.type !== 'click') return;
  const a = e.target.closest('[data-pga]'); if (a) { UI.aba = a.dataset.pga; closeM(); return render(); }
  const v = e.target.closest('[data-pgver]'); if (v) { UI.pessoa = v.dataset.pgver; UI.aba = 'espelho'; return render(); }
  if (e.target.closest('#pgimp')) { const p = G.P.find((x) => x.id === UI.pessoa); return imprimirEspelho(p.nome, G.mes, G.AN[p.id], G.cfg); }
  if (!G?.gere && !e.target.closest('[data-pgdec],[data-atest],[data-paok],[data-pajus]') && !(G?.ajusta && e.target.closest('[data-pglanc]')) && !(G?.just && e.target.closest('[data-pgjust],[data-pgjdel]'))) return;
  const at = e.target.closest('[data-atest]'); if (at) return abrirAtestado(at.dataset.atest);
  if (e.target.closest('#pmvs')) { const t = $('#pmvv').value.trim(), v = t ? +t.replace(/\./g, '').replace(',', '.') : null; if (t && !(v >= 0)) return toast('Confira o valor.');
    sb.rpc('definir_multa_atraso', { p_valor: v }).then(({ error }) => { if (error) return toast(error.message); toast('Valor da multa salvo.'); render(); }); return; }
  const aok = e.target.closest('[data-paok],[data-pajus]'); if (aok) { const id = +(aok.dataset.paok || aok.dataset.pajus); return formAdv(G.ATR.find((x) => x.id === id), render, !!aok.dataset.paok); }
  const mok = e.target.closest('[data-pmok],[data-pmjus]'); if (mok) { const id = +(mok.dataset.pmok || mok.dataset.pmjus); return formMulta(G.ATR.find((x) => x.id === id), render, !!mok.dataset.pmok); }
  const j = e.target.closest('[data-pgjust]'); if (j) return formJust(j.dataset.pgjust, render, (j.dataset.pgdias || '').split(',').filter(Boolean));
  const m = e.target.closest('[data-pgmed]'); if (m) { const [i, med] = m.dataset.pgmed.split('|'); return formMedida(calcularAlertas()[+i], med, render); }
  const l = e.target.closest('[data-pglanc]'); if (l) { const [pid, dia] = l.dataset.pglanc.split('|'); return formLancar(pid, dia, render); }
  const jd = e.target.closest('[data-pgjdel]'); if (jd) {
    if (!confirm('Excluir esta justificativa?')) return;
    sb.from('ponto_justificativas').delete().eq('id', jd.dataset.pgjdel).then(({ error }) => { if (error) return toast(error.message); toast('Justificativa excluída.'); render(); });
    return;
  }
  const d = e.target.closest('[data-pgdec]'); if (d) {
    const [id, ap] = d.dataset.pgdec.split('|'), aprovar = ap === '1';
    modal(`<h2>${aprovar ? 'Aprovar' : 'Recusar'} correção</h2><form class="form" id="fpd"><label class="f">Resposta para a pessoa ${aprovar ? '(opcional)' : ''}<input type="text" id="pdr" maxlength="300" ${aprovar ? '' : 'required'}></label>
      <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${aprovar ? 'Aprovar' : 'Recusar'}</button></div></form>`);
    $('#fpd').onsubmit = async (ev) => {
      ev.preventDefault();
      const { error } = await sb.rpc('decidir_correcao', { p_id: +id, p_aprovar: aprovar, p_resposta: $('#pdr').value });
      if (error) return toast(error.message);
      closeM(); toast(aprovar ? 'Correção aprovada.' : 'Correção recusada.'); render();
    };
  }
}

/* =====================================================================================
   PONTO ANTES DA ATIVAÇÃO (só o STO vê): os agentes ainda não batem ponto.
   Cada dia de segunda a sábado conta como trabalhado, com a jornada paga normalmente, menos os dias com
   falta, atestado ou outro motivo. Os motivos vêm do Ponto (Justificativas) e da Produtividade (motivo do dia
   e justificativa de improdutividade): um registro só, visto nas duas telas.
   ===================================================================================== */
const UIp = lembrar('preponto', { mes: null, aba: 'resumo', pessoa: '' }, ['mes', 'aba', 'pessoa']);
const SEM_DIA = ['Não escalado', 'Desligamento'];                 // dia que não entra na conta
const NAO_PAGO = ['Falta'];                                       // dia sem pagamento
let PRE = null;
function diaPre(p, d, X) {
  const just = justDe(X.J, p.id, d, p.agente_id), mk = p.agente_id ? X.MK[d]?.[p.agente_id] : null, jp = p.agente_id ? X.JP[d]?.[p.agente_id] : null;
  if (mk && SEM_DIA.includes(mk)) return null;
  if (dow(d) === 0 && !just && !mk) return null;
  const mot = just || mk;
  if (mot) {
    const falta = NAO_PAGO.includes(mot);
    return { dia: d, st: mot, cls: falta ? 'co' : mot === 'Atestado' ? 'yl' : 'ln', falta, atestado: mot === 'Atestado', abono: !falta && mot !== 'Atestado', min: 0, onde: just ? 'Ponto' : 'Produtividade', jp };
  }
  return { dia: d, st: 'Horas pagas', cls: 'ok', trab: true, min: X.cfg.jornada_min, jp };
}
function periodoPre(p, ini, fim, X) {
  const dias = [], tot = { trab: 0, min: 0, faltas: 0, atestados: 0, abonos: 0, justs: 0 };
  const inicio = p.desde && p.desde > ini ? p.desde : ini;
  for (let d = inicio; d <= fim && d <= today(); d = addD(d, 1)) {
    const r = diaPre(p, d, X); if (!r) continue;
    dias.push(r);
    if (r.trab) { tot.trab++; tot.min += r.min; }
    if (r.falta) tot.faltas++; if (r.atestado) tot.atestados++; if (r.abono) tot.abonos++; if (r.jp) tot.justs++;
  }
  return { dias, tot };
}
const jpTxt = (j) => j ? `${j.motivo}${j.de ? ` ${String(j.de).slice(0, 5)}${j.ate ? '–' + String(j.ate).slice(0, 5) : ''}` : ''}${j.obs ? ' · ' + j.obs : ''}` : '';

async function paginaPrePonto(ctx) {
  const mes = UIp.mes || mesAtual(), ini = `${mes}-01`, fim = fimMes(mes);
  const cfg = await config();
  let ps, j, mk, jp, ag;
  try {
    [ps, j, mk, jp, ag] = await Promise.all([sb.rpc('ponto_pessoas'),
      sb.from('ponto_justificativas').select('*').lte('inicio', fim).gte('fim', ini).order('inicio', { ascending: false }),
      sb.from('marcacoes_dia').select('data, agente_id, status').gte('data', ini).lte('data', fim),
      sb.from('justificativas_prod').select('*').gte('data', ini).lte('data', fim),
      sb.from('agentes').select('id, agente_ramais(desde)')]);
    const er = [ps, j, mk].find((r) => r.error)?.error; if (er) throw er;
  } catch (e) { return `<div class="card">Não foi possível carregar o ponto: ${esc(e.message)}</div>`; }
  const MK = {}; for (const x of mk.data || []) (MK[x.data] ??= {})[x.agente_id] = x.status;
  const JP = {}; for (const x of jp.data || []) (JP[x.data] ??= {})[x.agente_id] = x;
  // começa a contar no primeiro ramal do agente (quem entrou no meio do mês não ganha dias antes de entrar)
  const desde = Object.fromEntries((ag.data || []).map((a) => [a.id, (a.agente_ramais || []).map((r) => r.desde).filter(Boolean).sort()[0] || null]));
  const P = (ps.data || []).filter((p) => ['agente', 'closer'].includes(p.perfil)).map((p) => ({ ...p, desde: p.agente_id ? desde[p.agente_id] : null }));
  const X = { J: j.data || [], MK, JP, cfg };
  const AN = Object.fromEntries(P.map((p) => [p.id, periodoPre(p, ini, fim, X)]));
  PRE = { ctx, mes, ini, fim, P, X, AN, cfg };
  const abas = [['resumo', 'Horas pagas'], ['espelho', 'Espelho'], ['justificativas', 'Faltas e atestados']];
  const top = `<div class="top"><div><h1>Ponto</h1><div class="sub">Os agentes ainda não batem ponto. Todo dia de segunda a sábado conta como trabalhado (${fmtMin(cfg.jornada_min)} pagas), menos os dias com falta, atestado ou outro motivo. · ${nomeMes(mes)}</div></div>
    <div class="ctrls"><button class="btn s" id="pgescala">Escala do sábado</button><button class="btn s" id="pgativar">Ativar o ponto para todos</button><select id="ppmes2">${meses().map((m) => `<option value="${m}" ${m === mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>
    <div class="segm mb" style="flex-wrap:wrap">${abas.map(([k, n]) => `<button data-ppa="${k}" class="${UIp.aba === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  if (!P.length) return top + '<div class="card"><div class="empty">Nenhum agente ou closer ativo.</div></div>';
  return top + ({ resumo: preResumo, espelho: preEspelho, justificativas: preJust }[UIp.aba] || preResumo)();
}

function preResumo() {
  const { P, AN, cfg, fim } = PRE, ate = fim < today() ? fim : today();
  return `<div class="card"><h2>Horas pagas até ${curta(ate)}</h2><div class="scroll"><table class="t fut"><thead><tr><th>Pessoa</th><th class="n">Dias trabalhados</th><th class="n">Horas pagas</th><th class="n">Faltas</th><th class="n">Atestados</th><th class="n">Outros motivos</th><th></th></tr></thead><tbody>
    ${P.map((p) => { const t = AN[p.id].tot; return `<tr class="clk" data-ppver="${p.id}"><td>${pessoaCel(p)}</td><td class="n">${t.trab}</td><td class="n"><b>${fmtMin(t.min)}</b></td>
      <td class="n">${t.faltas ? `<span class="tag co">${t.faltas}</span>` : 0}</td><td class="n">${t.atestados ? `<span class="tag yl">${t.atestados}</span>` : 0}</td><td class="n">${t.abonos}</td>
      <td><button class="btn s" data-ppjust="${p.id}">Lançar falta ou atestado</button></td></tr>`; }).join('')}</tbody></table></div>
    <p class="sm mut">Dia trabalhado = ${fmtMin(cfg.jornada_min)} pagas. Faltas e atestados lançados aqui ou na Produtividade (motivo do dia) aparecem nas duas telas. Clique numa pessoa para ver o espelho.</p></div>`;
}

function tabelaPre(A) {
  return `<div class="scroll"><table class="t fut"><thead><tr><th>Dia</th><th>Situação</th><th class="n">Horas pagas</th><th>Justificativa</th></tr></thead><tbody>
    ${A.dias.map((d) => `<tr${d.falta ? ' class="patrl"' : ''}><td style="white-space:nowrap">${WD[dow(d.dia)]} ${curta(d.dia).slice(0, 5)}</td><td><span class="tag ${d.cls}">${esc(d.st)}</span>${d.onde ? ` <span class="sm mut">lançado em ${d.onde}</span>` : ''}</td>
      <td class="n">${d.trab ? fmtMin(d.min) : '—'}</td><td class="sm">${esc(jpTxt(d.jp))}</td></tr>`).join('') || '<tr><td colspan="4" class="mut">Nenhum dia no período.</td></tr>'}</tbody></table></div>`;
}

function preEspelho() {
  const { P, AN } = PRE; if (!UIp.pessoa || !P.some((p) => p.id === UIp.pessoa)) UIp.pessoa = P[0].id;
  const p = P.find((x) => x.id === UIp.pessoa), A = AN[p.id], t = A.tot;
  const k = (l, v, n = '', cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  return `<div class="card"><div class="row mb" style="gap:8px;flex-wrap:wrap"><select id="pppes">${P.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select><span class="sp"></span>
    <button class="btn s" data-ppjust="${p.id}">Lançar falta ou atestado</button><button class="btn s" id="ppimp2">Imprimir</button></div>
    <div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(9em,1fr))">${k('Horas pagas', fmtMin(t.min), `${pl(t.trab, 'dia trabalhado', 'dias trabalhados')}`, 'hl')}${k('Faltas', t.faltas, '', t.faltas ? 'al' : '')}${k('Atestados', t.atestados)}${k('Outros motivos', t.abonos, 'folga, férias, feriado…')}</div>
    ${tabelaPre(A)}</div>`;
}

function preJust() {
  const { X, P, ini, fim } = PRE, nome = (j) => j.perfil_id ? P.find((p) => p.id === j.perfil_id)?.nome : j.agente_id ? P.find((p) => p.agente_id === j.agente_id)?.nome : 'Todos';
  const doPonto = X.J.map((j) => ({ de: j.inicio, txt: `<b class="sm">${esc(nome(j) || '—')} · ${esc(j.tipo)}</b><div class="sm mut">${curta(j.inicio)}${j.fim !== j.inicio ? ' a ' + curta(j.fim) : ''}${j.obs ? ' · ' + esc(j.obs) : ''}${j.por ? ' · ' + esc(j.por) : ''} · lançado no Ponto</div>${j.anexo && VE_AT(PRE.ctx) ? `<button class="lgh" data-atest="${esc(j.anexo)}">ver atestado</button>` : ''}`, del: j.id }));
  const daProd = [];
  for (const [d, m] of Object.entries(X.MK)) for (const [ag, st] of Object.entries(m)) { const p = P.find((x) => x.agente_id === ag); if (p && d >= ini && d <= fim) daProd.push({ de: d, txt: `<b class="sm">${esc(p.nome)} · ${esc(st)}</b><div class="sm mut">${curta(d)} · motivo do dia na Produtividade</div>` }); }
  for (const [d, m] of Object.entries(X.JP)) for (const [ag, j] of Object.entries(m)) { const p = P.find((x) => x.agente_id === ag); if (p) daProd.push({ de: d, txt: `<b class="sm">${esc(p.nome)} · ${esc(j.motivo)}</b><div class="sm mut">${curta(d)}${j.de ? ' · ' + esc(jpTxt(j).slice(j.motivo.length).trim()) : j.obs ? ' · ' + esc(j.obs) : ''} · justificativa na Produtividade (dia pago)</div>` }); }
  const L = [...doPonto, ...daProd].sort((a, b) => (a.de < b.de ? 1 : -1));
  return `<div class="card"><div class="row mb"><h2 style="margin:0">Faltas, atestados e justificativas do mês</h2><span class="sp"></span><button class="btn p" data-ppjust="">Lançar</button></div>
    ${L.length ? `<div class="list">${L.map((x) => `<div class="li"><div class="tx">${x.txt}</div>${x.del ? `<button class="btn s" data-ppjdel="${x.del}">Excluir</button>` : ''}</div>`).join('')}</div>` : '<div class="empty">Nada lançado no mês.</div>'}
    <p class="sm mut">Os motivos lançados na Produtividade só podem ser alterados lá.</p></div>`;
}

function formJustPre(pid, render) {
  const { P } = PRE;
  modal(`<h2>Lançar falta ou atestado</h2><form class="form" id="fpj2">
    <label class="f">Quem<select id="pjp2"><option value="">Todos (feriado, folga geral)</option>${P.map((p) => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
    <label class="f">Tipo<select id="pjt2">${JUST.map((t) => `<option>${t}</option>`).join('')}</select></label>
    <div class="fr"><label class="f">De<input type="date" id="pji2" required value="${today()}"></label><label class="f">Até<input type="date" id="pjf2" required value="${today()}"></label></div>
    <label class="f">Observação<input type="text" id="pjo2" maxlength="200" placeholder="Ex.: atestado de 2 dias"></label>
    ${campoAtestado('pja2', PRE.ctx)}
    <div class="err" id="pjerr2"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  ligarAtestado('pjt2', 'pja2');
  $('#fpj2').onsubmit = async (ev) => {
    ev.preventDefault();
    const quem = P.find((p) => p.id === $('#pjp2').value);
    const o = { perfil_id: quem && quem.conta !== false ? quem.id : null, agente_id: quem && quem.conta === false ? quem.agente_id : null, tipo: $('#pjt2').value, inicio: $('#pji2').value, fim: $('#pjf2').value, obs: $('#pjo2').value.trim() || null, por: PRE.ctx.perfil.nome };
    if (!o.inicio || !o.fim || o.fim < o.inicio) return ($('#pjerr2').textContent = 'Confira as datas.');
    try { o.anexo = await enviarAtestado('pja2', 'pjt2', quem); } catch (e) { return ($('#pjerr2').textContent = e.message); }
    // aviso de duplicado: mesma pessoa com lançamento que cobre algum desses dias
    const rep = PRE.X.J.filter((j) => j.inicio <= o.fim && j.fim >= o.inicio && (quem ? (j.perfil_id && j.perfil_id === o.perfil_id) || (j.agente_id && j.agente_id === (o.agente_id || quem.agente_id)) : !j.perfil_id && !j.agente_id));
    if (rep.length && !confirm(`Já existe lançamento nesse período: ${rep.map((j) => `${j.tipo} de ${curta(j.inicio)}${j.fim !== j.inicio ? ' a ' + curta(j.fim) : ''}`).join('; ')}.\nLançar de novo?`)) return;
    const { error } = await sb.from('ponto_justificativas').insert(o);
    if (error) return ($('#pjerr2').textContent = error.message);
    closeM(); toast('Lançado.'); render();
  };
}

function imprimirPre(p, A) {
  const w = window.open('', '_blank'); if (!w) return toast('Libere as janelas do navegador para imprimir.');
  const t = A.tot;
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Espelho de ponto · ${esc(p.nome)} · ${nomeMes(PRE.mes)}</title>
  <style>body{font:12px/1.4 system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0}p{margin:4px 0 14px;color:#555}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}th{background:#f2f2f2}.n{text-align:right}.tot{margin-top:12px}.ass{margin-top:48px;display:flex;gap:60px}.ass div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center}</style></head><body>
  <h1>Espelho de ponto</h1><p>${esc(p.nome)} · ${nomeMes(PRE.mes)} · dia trabalhado = ${fmtMin(PRE.cfg.jornada_min)} pagas</p>
  <table><thead><tr><th>Dia</th><th>Situação</th><th class="n">Horas pagas</th><th>Justificativa</th></tr></thead><tbody>
  ${A.dias.map((d) => `<tr><td>${WD[dow(d.dia)]} ${curta(d.dia)}</td><td>${esc(d.st)}</td><td class="n">${d.trab ? fmtMin(d.min) : '—'}</td><td>${esc(jpTxt(d.jp))}</td></tr>`).join('')}
  </tbody></table><div class="tot">Dias trabalhados: <b>${t.trab}</b> · Horas pagas: <b>${fmtMin(t.min)}</b> · Faltas: <b>${t.faltas}</b> · Atestados: <b>${t.atestados}</b> · Outros motivos: <b>${t.abonos}</b></div>
  <div class="ass"><div>${esc(p.nome)}</div><div>VORA · STO</div></div></body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);   // o imprimir é chamado daqui: a página impressa não roda script próprio
}

function acoesPrePonto(e, render) {
  if (e.type === 'change' && e.target.id === 'ppmes2') { UIp.mes = e.target.value; return render(); }
  if (e.type === 'change' && e.target.id === 'pppes') { UIp.pessoa = e.target.value; return render(); }
  if (e.type !== 'click' || !PRE) return;
  const a = e.target.closest('[data-ppa]'); if (a) { UIp.aba = a.dataset.ppa; return render(); }
  const j = e.target.closest('[data-ppjust]'); if (j) return formJustPre(j.dataset.ppjust, render);
  const v = e.target.closest('[data-ppver]'); if (v) { UIp.pessoa = v.dataset.ppver; UIp.aba = 'espelho'; return render(); }
  if (e.target.closest('#ppimp2')) { const p = PRE.P.find((x) => x.id === UIp.pessoa); return imprimirPre(p, PRE.AN[p.id]); }
  const at = e.target.closest('[data-atest]'); if (at) return abrirAtestado(at.dataset.atest);
  const jd = e.target.closest('[data-ppjdel]'); if (jd) {
    if (!confirm('Excluir este lançamento?')) return;
    sb.from('ponto_justificativas').delete().eq('id', jd.dataset.ppjdel).then(({ error }) => { if (error) return toast(error.message); toast('Lançamento excluído.'); render(); });
  }
}

/* ---------- destaque no topo de todas as telas: próxima batida de hoje ---------- */
export const BATEM = ['agente', 'closer', 'suporte', 'admin'];   // heads não batem ponto
export async function proximaBatida(ctx) {
  if (!ctx.pontoAtivo || !BATEM.includes(ctx.perfil?.perfil) || dow(today()) === 0) return null;
  const { data, error } = await sb.from('ponto_batidas').select('tipo, hora').eq('perfil_id', ctx.perfil.id).eq('dia', today());
  if (error) return null;
  const B = Object.fromEntries((data || []).map((b) => [b.tipo, b])), pul = SEM_PAUSA.has(ctx.perfil.perfil) && !B.pausa_saida && (B.saida || await pulouPausa(ctx.perfil.id, today())),
    ordem = tiposDoDia(today()).map(([k]) => k).filter((k) => !(pul && k.startsWith('pausa') && !B[k]));
  const ult = Math.max(-1, ...Object.keys(B).map((k) => ordem.indexOf(k)));
  return { prox: ordem[ult + 1] || null, feitas: Object.keys(B).length, total: ordem.length, B };
}
const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
/* horários previstos do dia: no sábado 9h–14h, almoço de 30 min às 12h */
function horariosDoDia(dia, cfg) {
  if (dow(dia) !== 6) return cfg;
  const ent = minStr(cfg.entrada_sabado || '09:00'), alm = cfg.almoco_sabado_min ?? 30;
  return { ...cfg, entrada: hm(ent), almoco_saida: hm(ent + 180), almoco_volta: hm(ent + 180 + alm), saida: cfg.saida_sabado || hm(ent + (cfg.jornada_sabado_min ?? 270) + alm) };
}
/* horário previsto da próxima batida (minutos do dia). Voltas contam a partir da saída real. */
function previstoMin(pb, cfg) {
  const sab = dow(today()) === 6, real = (t) => (pb.B?.[t] ? minTs(pb.B[t].hora) : null);
  const ent = minStr((sab ? cfg.entrada_sabado : cfg.entrada) || cfg.entrada || '10:00');
  const almMin = sab ? (cfg.almoco_sabado_min ?? 30) : cfg.almoco_min;
  switch (pb.prox) {
    case 'entrada': return ent;
    case 'almoco_saida': return sab ? ent + 180 : minStr(cfg.almoco_saida);
    case 'almoco_volta': return (real('almoco_saida') ?? (sab ? ent + 180 : minStr(cfg.almoco_saida))) + almMin;
    case 'pausa_saida': return minStr(cfg.pausa_saida);
    case 'pausa_volta': return (real('pausa_saida') ?? minStr(cfg.pausa_saida)) + cfg.pausa_min;
    case 'saida': return sab ? ent + (cfg.jornada_sabado_min ?? 270) + almMin : minStr(cfg.saida);
    default: return null;
  }
}
/* a faixa laranja só aparece a partir de 10 min antes da próxima batida (e fica até ela ser feita) */
export async function faixaPonto(ctx, pb) {
  ctx.faixaOn = false;
  if (!pb || !pb.prox || ctx.rota === 'ponto') return '';
  const cfg = await config().catch(() => PADRAO);
  const prev = previstoMin(pb, cfg), agora = minStr(hSP(new Date().toISOString()));
  if (prev != null && agora < prev - 10) return '';
  ctx.faixaOn = true;
  return `<a class="pfx" href="#ponto"><span class="pfxi">⏱</span><span><b>Bater ponto · ${esc(nomeTipo(pb.prox))}</b><small>previsto ${prev != null ? hm(prev) : cfg[pb.prox]} · ${pb.feitas} de ${pb.total || 6} batidas hoje</small></span><span class="pfxb">Bater agora ›</span></a>`;
}
/* a faixa deveria estar na tela agora? (para o relógio de 1 min) */
export async function faixaDeveAparecer(ctx) {
  const pb = await proximaBatida(ctx).catch(() => null);
  if (!pb || !pb.prox || ctx.rota === 'ponto') return false;
  const cfg = await config().catch(() => PADRAO), prev = previstoMin(pb, cfg);
  return prev == null || minStr(hSP(new Date().toISOString())) >= prev - 10;
}

/* resumo para o suporte: alertas e pedidos de correção do mês */
export async function resumoPontoSuporte() {
  try {
    if (!(await pontoAtivo())) return '';
    const mes = mesAtual(), ini = `${mes}-01`, fim = fimMes(mes), cfg = await config();
    const [D, ps, sol, med] = await Promise.all([carregar(ini, today()), sb.rpc('ponto_pessoas'), sb.from('ponto_solicitacoes').select('perfil_id, status').eq('status', 'pendente'), sb.from('ponto_medidas').select('*').eq('mes', ini)]);
    if (ps.error) return '';
    const P = ps.data || [];
    G = { gere: true, cfg, mes, ini, fim, P, D, AN: Object.fromEntries(P.map((p) => [p.id, analisarPeriodo(p.id, ini, fim, D.BAT, D.J, D.EXP, cfg, { agenteId: p.agente_id, semConta: p.conta === false, perfil: p.perfil })])), MED: med.data || [], SOL: sol.data || [], ctx: null };
    const al = calcularAlertas().filter((a) => !a.info);
    const hoje = today(), bateram = new Set(D.BAT.filter((b) => b.dia === hoje).map((b) => b.perfil_id)).size, comConta = P.filter((p) => p.conta !== false).length;
    return `<div class="card mb"><div class="row"><h2 style="margin:0">Ponto</h2><span class="sp"></span><a class="btn s" href="#pontogestao">Abrir</a></div>
      <p class="sm" style="margin:8px 0 0">Hoje: <b>${bateram}</b> de ${comConta} com batida${al.length ? ` · <span class="tag co">${pl(al.length, 'alerta', 'alertas')}</span>` : ' · sem alertas'}</p>
      ${al.slice(0, 5).map((a) => `<div class="sm" style="margin-top:4px">• ${a.p ? `<b>${esc(a.p.nome)}</b>: ` : ''}${esc(a.tx)}</div>`).join('')}</div>`;
  } catch { return ''; }
}
