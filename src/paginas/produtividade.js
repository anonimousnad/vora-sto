/* Produtividade, Importações e Pendências da leitura (telefonia) */
import { sb } from '../sb.js';
import { afastados, limparAfastados } from '../ausentes.js';
import { FA } from './agente.js';
import { caixaLeads, importarLeads, resumoLeads } from './leads.js';
import { $, esc, hm, fdy, WD, MES, dow, addD, nf, n1, ini, today, ic, toast, modal, closeM, lembrar } from '../ui.js';

/* ---------------- estado da página ---------------- */
const UI = lembrar('produtividade', { dia: null, vis: 'dia', modo: 'total', eq: '', ini: null, fim: null, pdAg: null }, ['dia', 'vis', 'modo', 'eq', 'ini', 'fim', 'pdAg']);
const C = { equipes: [], agentes: [], cfg: {}, just: {}, vinc: {}, deslig: {} };   // cadastros (deslig: data do desligamento)
let R = { M: {}, conf: {}, datas: [] };                                // apuração lida do banco
let MK = {};                                                           // marcações (folga, falta…)
let PJ = [];                                                           // justificativas do Ponto (falta, atestado…)
let JUS = {};                                                          // justificativas de improdutividade (dia → agente → registro)
const MOT_JUS = ['Saída no meio do expediente', 'Saída antecipada', 'Chegada atrasada', 'Atestado', 'Problema técnico (sistema, telefone, internet)', 'Treinamento ou reunião', 'Pausa autorizada', 'Outro'];
let OBS = {};                                                          // observações do dia por equipe

const MOTIVOS = ['Falta', 'Atestado', 'Folga', 'Feriado', 'Afastamento', 'Férias', 'Desligamento', 'Não escalado', 'Outro'];
const agentes = () => C.agentes.filter((a) => a.papel === 'agente');
const closers = () => C.agentes.filter((a) => a.papel === 'closer');
const AG = (id) => C.agentes.find((a) => a.id === id);
const faixa = (s) => s == null ? null : s < (C.cfg.faixa_baixa_min ?? 90) * 60 ? 'Baixa' : s >= (C.cfg.faixa_alta_min ?? 180) * 60 ? 'Alta' : 'Intermediária';
const ftag = (f) => f ? `<span class="tag ${f === 'Baixa' ? 'co' : f === 'Alta' ? 'dk' : ''}">${f}</span>` : '';
const agCell = (a) => `<div class="who"><span class="av">${esc(ini(a.nome))}</span><div><b>${esc(a.nome)}</b><small>${esc(a.ramais.filter((x) => !x.ate).map((x) => x.r).join(' · '))}</small></div></div>`;

/* ---------------- leitura do banco ---------------- */
async function todas(q) {           // pagina consultas grandes (limite de 1000 linhas por chamada)
  const out = []; let de = 0;
  for (;;) {
    const { data, error } = await q().range(de, de + 999);
    if (error) throw error;
    out.push(...data); if (data.length < 1000) return out; de += 1000;
  }
}

async function carregarCadastros(admin) {
  const [eq, ag, cf] = await Promise.all([
    sb.from('equipes').select('*').eq('ativo', true).order('ordem'),
    sb.from('agentes').select('*, agente_ramais(ramal, desde, ate), agente_nomes(nome)').order('ordem'),
    sb.from('configuracoes').select('*'),
  ]);
  for (const r of [eq, ag, cf]) if (r.error) throw r.error;
  C.equipes = eq.data;
  C.agentes = ag.data.map((a) => ({ ...a, equipe: a.equipe_id, eqRef: a.escopo_equipe_id,
    ramais: (a.agente_ramais || []).map((x) => ({ r: x.ramal, desde: x.desde, ate: x.ate })),
    alias: (a.agente_nomes || []).map((x) => x.nome) }));
  C.cfg = Object.fromEntries(cf.data.map((x) => [x.chave, x.valor]));
  const dl = await sb.from('marcacoes_dia').select('data, agente_id').eq('status', 'Desligamento');
  C.deslig = {}; for (const x of dl.data || []) if (!C.deslig[x.agente_id] || x.data > C.deslig[x.agente_id]) C.deslig[x.agente_id] = x.data;
  for (const a of C.agentes) if (!a.ativo && !C.deslig[a.id]) { const fim = a.ramais.map((r) => r.ate).filter(Boolean).sort().pop(); if (fim) C.deslig[a.id] = fim; }
  if (admin) {
    const [js, vj] = await Promise.all([sb.from('ramais_justificados').select('*'), sb.from('vinculos_justificados').select('*')]);
    C.just = Object.fromEntries((js.data || []).map((x) => [x.ramal, x.motivo]));
    C.vinc = Object.fromEntries((vj.data || []).map((x) => [x.chave, x.motivo]));
  }
}

async function carregarPeriodo(a, b) {
  const [pd, ap, mk] = await Promise.all([
    todas(() => sb.from('produtividade_dia').select('*').gte('data', a).lte('data', b).order('data').order('agente_id')),
    sb.from('apuracao_dia').select('data, conf').gte('data', a).lte('data', b),
    sb.from('marcacoes_dia').select('*').gte('data', a).lte('data', b),
  ]);
  const [ob, js, pj] = await Promise.all([sb.from('observacoes_dia').select('*').gte('data', a).lte('data', b), sb.from('justificativas_prod').select('*').gte('data', a).lte('data', b),
    sb.from('ponto_justificativas').select('tipo, inicio, fim, agente_id, perfil_id, perfis(agente_id)').lte('inicio', b).gte('fim', a)]);
  // faltas e atestados lançados no Ponto valem aqui também (agente_id direto, pela conta, ou para todos)
  PJ = (pj.data || []).map((x) => ({ tipo: x.tipo, inicio: x.inicio, fim: x.fim, ag: x.agente_id || x.perfis?.agente_id || null, todos: !x.agente_id && !x.perfil_id }));
  JUS = {}; for (const x of js.data || []) (JUS[x.data] ??= {})[x.agente_id] = x;
  OBS = {}; for (const x of ob.data || []) (OBS[x.data] ??= {})[x.equipe_id] = x.texto;
  R.M = {}; R.conf = {}; MK = {};
  for (const x of pd) (R.M[x.data] ??= {})[x.agente_id] = { t: x.tempo, c: x.contatos, a: x.atendidas, d: x.discagens, h: x.horas };
  for (const x of ap.data || []) R.conf[x.data] = x.conf;
  for (const x of mk.data || []) (MK[x.data] ??= {})[x.agente_id] = x.status;
}

async function datasImportadas() {
  const { data } = await sb.from('apuracao_dia').select('data').order('data');
  return (data || []).map((x) => x.data);
}

/* ---------------- apuração (mesmas regras da prévia) ---------------- */
const isInt = (n) => { const d = String(n || '').replace(/\D/g, ''); return d.length > 0 && d.length <= 5; };
const norm = (n) => { let d = String(n || '').replace(/\D/g, ''); if (d.length >= 12 && d.startsWith('55')) d = d.slice(2); return d.replace(/^0+/, ''); };
const ramalOn = (a, r, date) => a.ramais.some((x) => x.r === r && date >= x.desde && (!x.ate || date <= x.ate));

function apurarLinhas(linhas) {
  const SYS = new Set(C.cfg.numeros_sistema || []);
  const minC = +(C.cfg.min_contato_seg || 0);
  const byName = {};
  for (const a of C.agentes) [a.nome, ...a.alias].forEach((n) => (byName[n.trim().toLowerCase()] = a));
  const agR = (r, date) => C.agentes.find((a) => ramalOn(a, r, date));
  const M = {}, pend = {}, unk = {}, conf = {};
  for (const row of linhas) {
    const date = row.data, hr = row.hora, o = row.origem, de = row.destino, rd = row.ramal_destino, dur = row.duracao, st = row.status, tp = row.tipo;
    const usr = row.usuario || ''; const uname = usr.split(' - ')[0].trim();
    const K = (conf[date] ??= { orig: 0, atr: 0, cl: 0, an: 0, sr: 0, js: 0, int: 0 }); K.orig++;
    const naoCad = (ram) => {
      if (C.just[ram]) { K.js++; return; }
      const u = ((unk[date] ??= {})[ram] ??= { ramal: ram, n: 0, usr: new Set() });
      u.n++; if (uname) u.usr.add(usr); K.an++;
    };
    let a, ext;
    if (tp === 'D') {
      ext = o; if (!rd) { K.sr++; continue; }
      a = agR(rd, date); const cand = uname ? byName[uname.toLowerCase()] : null;
      if (a && uname && cand !== a) {
        const k = rd + '|' + (cand ? cand.id : uname);
        if (C.vinc[k]) K.js++; else { ((pend[date] ??= {})[k] ??= { k, ramal: rd, cand: cand?.id || null, usr: uname, titular: a.id, n: 0 }).n++; K.an++; }
        continue;
      }
      if (!a) {
        if (cand) { const k = rd + '|' + cand.id; if (C.vinc[k]) K.js++; else { ((pend[date] ??= {})[k] ??= { k, ramal: rd, cand: cand.id, usr: uname, titular: null, n: 0 }).n++; K.an++; } }
        else naoCad(rd);
        continue;
      }
    } else {
      ext = de; if (isInt(de)) { K.int++; continue; }
      a = agR(o, date); if (!a) { naoCad(o); continue; }
    }
    if (!a.ativo && !a.ramais.some((x) => x.ate)) { K.js++; continue; }   // desligado sem data: fora; com data, o ramal já limita o período
    if (a.papel === 'closer') K.cl++; else K.atr++;
    const m = ((M[date] ??= {})[a.id] ??= { t: 0, c: new Set(), a: 0, d: 0, h: Array(14).fill(0) });
    m.d++; const hh = +String(hr).slice(0, 2); if (hh >= 8 && hh <= 21) m.h[hh - 8]++;
    if (st === 'A') { m.a++; m.t += dur; const e = norm(ext); if (e && !isInt(e) && !SYS.has(e) && dur >= minC) m.c.add(e); }
  }
  return { M, pend, unk, conf };
}

async function reapurar(datas, avisar = true) {
  datas = [...new Set(datas)].sort();
  if (!datas.length) return;
  await carregarCadastros(true);
  // um dia por consulta (índice data+id), 4 dias de cada vez: antes era o mês inteiro paginado, relendo a tabela a cada página
  const linhas = [];
  for (let i = 0; i < datas.length; i += 4) {
    const partes = await Promise.all(datas.slice(i, i + 4).map((d) => todas(() => sb.from('chamadas').select('data,hora,origem,destino,ramal_destino,usuario,duracao,status,tipo').eq('data', d).order('id'))));
    partes.forEach((x) => linhas.push(...x));
  }
  const { M, pend, unk, conf } = apurarLinhas(linhas);
  const pd = [], pe = [];
  for (const d in M) for (const id in M[d]) { const m = M[d][id]; pd.push({ data: d, agente_id: id, tempo: m.t, contatos: m.c.size, atendidas: m.a, discagens: m.d, horas: m.h }); }
  for (const d in pend) for (const k in pend[d]) pe.push({ data: d, tipo: 'vinculo', chave: k, dados: pend[d][k] });
  for (const d in unk) for (const r in unk[d]) pe.push({ data: d, tipo: 'ramal', chave: r, dados: { ...unk[d][r], usr: [...unk[d][r].usr] } });
  const passos = [
    sb.from('produtividade_dia').delete().in('data', datas),
    sb.from('apuracao_pendencias').delete().in('data', datas),
  ];
  for (const r of await Promise.all(passos)) if (r.error) throw r.error;
  for (let i = 0; i < pd.length; i += 500) { const { error } = await sb.from('produtividade_dia').insert(pd.slice(i, i + 500)); if (error) throw error; }
  if (pe.length) { const { error } = await sb.from('apuracao_pendencias').insert(pe); if (error) throw error; }
  const { error } = await sb.from('apuracao_dia').upsert(datas.filter((d) => conf[d]).map((d) => ({ data: d, conf: conf[d], apurado_em: new Date().toISOString() })));
  if (error) throw error;
  if (avisar) toast('Indicadores recalculados.');
}

/* ---------------- importação do CSV ---------------- */
const COLS = { 'Data Ligação': 'dt', 'Origem': 'o', 'Destino': 'de', 'Ramal Destino': 'rd', 'Usuário': 'u', 'Duração': 'du', 'Status': 'st', 'Tipo Mailing': 'tp' };
function parseCSV(t) { const out = []; let row = [], f = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',' || c === ';') { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); f = ''; if (row.length > 1 || row[0]) out.push(row); row = []; } else f += c; } if (f || row.length) { row.push(f); out.push(row); } return out; }

async function importar(files, render) {
  const msgs = [], todasDatas = [];
  const { data: { user } } = await sb.auth.getUser();
  for (const file of files) {
    if (!/\.csv$/i.test(file.name)) { msgs.push(`${file.name}: não é CSV.`); continue; }
    const rows = parseCSV(await file.text()); const h = rows[0]?.map((x) => x.replace(/^﻿/, '').trim()) || [];
    const ix = {}; for (const k in COLS) { const i = h.indexOf(k); if (i >= 0) ix[COLS[k]] = i; }
    let li = h.findIndex((x) => x === '' || /^Unnamed/i.test(x)); if (li < 0) li = h.length - 1;
    const falta = Object.keys(COLS).filter((k) => h.indexOf(k) < 0);
    if (falta.length) { msgs.push(`${file.name}: formato diferente do esperado. Colunas não encontradas: ${falta.join(', ')}. Nada foi importado.`); continue; }
    const out = []; let bad = 0; const vistos = new Set();
    for (const r of rows.slice(1)) {
      const dt = r[ix.dt] || '', m = dt.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2}:\d{2})/), du = (r[ix.du] || '').match(/^(\d+):(\d{2}):(\d{2})$/);
      if (!m || !du) { bad++; continue; }
      const linha = { data: `${m[3]}-${m[2]}-${m[1]}`, hora: m[4], origem: r[ix.o] || '', destino: r[ix.de] || '', ramal_destino: r[ix.rd] || '', usuario: r[ix.u] || '',
        duracao: +du[1] * 3600 + +du[2] * 60 + +du[3], status: { ANSWERED: 'A', 'NO ANSWER': 'N', BUSY: 'B' }[r[ix.st]] || String(r[ix.st] || '?').slice(0, 1),
        tipo: /DISCADOR/i.test(r[ix.tp]) ? 'D' : 'M', link: (r[li] || '').split('file=').pop().slice(-60) };
      linha.chave = [linha.data, linha.hora, linha.origem, linha.destino, linha.ramal_destino, linha.usuario, linha.duracao, linha.status, linha.tipo, linha.link].join('|');
      if (vistos.has(linha.chave)) continue; vistos.add(linha.chave);
      out.push(linha);
    }
    const datas = [...new Set(out.map((x) => x.data))].sort();
    const { data: imp, error: e1 } = await sb.from('importacoes').insert({ arquivo: file.name, linhas: rows.length - 1, datas, por: user.id }).select('id').single();
    if (e1) { msgs.push(`${file.name}: erro ao registrar (${e1.message}).`); continue; }
    let novas = 0;
    for (let i = 0; i < out.length; i += 500) {
      const lote = out.slice(i, i + 500).map((x) => ({ ...x, importacao_id: imp.id }));
      const { data, error } = await sb.from('chamadas').upsert(lote, { onConflict: 'chave', ignoreDuplicates: true }).select('id');
      if (error) { msgs.push(`${file.name}: erro ao gravar (${error.message}).`); break; }
      novas += data.length;
    }
    const dup = rows.length - 1 - bad - novas;
    await sb.from('importacoes').update({ novas, duplicadas: dup }).eq('id', imp.id);
    todasDatas.push(...datas);
    msgs.push(`${file.name}: ${nf(novas)} registros novos${dup ? `, ${nf(dup)} idênticos ignorados` : ''}${bad ? `, ${bad} linhas com data ou duração inválida` : ''}.`);
    if (datas.length) UI.dia = datas[datas.length - 1];
  }
  if (todasDatas.length) {
    toast('Apurando…');
    try { await reapurar(todasDatas, false); } catch (e) { msgs.push('Erro na apuração: ' + e.message); }
  }
  await render();
  toast(msgs.join(' '));
}

export async function recalcularTudo() {
  const { data } = await sb.from('apuracao_dia').select('data, conf');
  await reapurar((data || []).filter((x) => !x.conf?.planilha).map((x) => x.data), false);   // dias vindos da planilha antiga não têm CSV
}

/* ---------------- telas ---------------- */
/* justificativa do dia: tag com o motivo (e o horário de saída); o admin clica para justificar ou editar */
function jusTag(d, id, admin) {
  const j = JUS[d]?.[id], hr = j && j.de ? ` ${j.de.slice(0, 5)}${j.ate ? '–' + j.ate.slice(0, 5) : ''}` : '';
  const tip = j ? esc([j.motivo + hr, j.obs].filter(Boolean).join(' · ')) : '';
  if (!admin) return j ? ` <span class="tag yl" title="${tip}">${esc(j.motivo.split(' (')[0])}${hr}</span>` : '';
  return j ? ` <button class="tag yl" data-jus="${d}|${id}" title="${tip} · clique para editar" style="border:0;cursor:pointer">${esc(j.motivo.split(' (')[0])}${hr}</button>`
    : ` <button class="btn s" data-jus="${d}|${id}" style="min-height:26px;font-size:12px;padding:2px 8px">Justificar</button>`;
}
function formJus(d, id, render) {
  const j = JUS[d]?.[id] || {}, outro = j.motivo && !MOT_JUS.includes(j.motivo);
  modal(`<h2>Justificar produtividade</h2><div class="sub">${esc(AG(id)?.nome || '')} · ${WD[dow(d)]} ${fdy(d)}</div>
    <form class="form" id="fjus">
      <label class="f">Motivo<select name="m" required><option value="">Escolher</option>${MOT_JUS.map((x) => `<option ${j.motivo === x || (x === 'Outro' && outro) ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <div class="fr"><label class="f">Saiu às (opcional)<input type="time" name="de" value="${j.de ? j.de.slice(0, 5) : ''}"></label><label class="f">Voltou às (opcional)<input type="time" name="ate" value="${j.ate ? j.ate.slice(0, 5) : ''}"></label></div>
      <label class="f">Observação (opcional)<textarea name="o" rows="2" placeholder="Ex.: saiu para consulta médica e não voltou.">${esc(outro ? [j.motivo, j.obs].filter(Boolean).join(' · ') : j.obs || '')}</textarea></label>
      <div class="err" id="fjerr"></div>
      <div class="foot">${j.motivo ? '<button type="button" class="btn" id="fjdel">Remover justificativa</button>' : ''}<span class="sp"></span><button class="btn p">Salvar</button></div>
    </form>`);
  $('#fjus').onsubmit = async (ev) => {
    ev.preventDefault(); const f = ev.target;
    if (f.de.value && f.ate.value && f.ate.value <= f.de.value) return ($('#fjerr').textContent = 'A volta precisa ser depois da saída.');
    const { error } = await sb.from('justificativas_prod').upsert({ data: d, agente_id: id, motivo: f.m.value, de: f.de.value || null, ate: f.ate.value || null, obs: f.o.value.trim() || null, em: new Date().toISOString() });
    if (error) return ($('#fjerr').textContent = error.message);
    closeM(); toast('Justificativa salva.'); render();
  };
  $('#fjdel')?.addEventListener('click', async () => {
    if (!confirm('Remover esta justificativa?')) return;
    const { error } = await sb.from('justificativas_prod').delete().eq('data', d).eq('agente_id', id);
    if (error) return toast(error.message);
    closeM(); toast('Justificativa removida.'); render();
  });
}
function dayStatus(date, a) {
  const m = R.M[date]?.[a.id]; if (m) return { m };
  if (!R.conf[date]) return { s: 'sem importação' };
  const mk = MK[date]?.[a.id]; if (mk) return { s: mk, mk: true };
  const pj = PJ.find((x) => (x.todos || x.ag === a.id) && x.inicio <= date && x.fim >= date); if (pj) return { s: `${pj.tipo} (lançado no Ponto)` };
  if (dow(date) === 0) return { s: 'domingo' };
  if (a.papel === 'closer') return { s: 'Sem registros' };
  return { s: 'Sem registros', pend: true };
}
const soma = (ids, per) => { const t = { t: 0, c: 0, a: 0, d: 0, n: 0 }; for (const x of per) for (const id of ids) { const m = R.M[x]?.[id]; if (m) { t.t += m.t; t.c += m.c; t.a += m.a; t.d += m.d; t.n++; } } return t; };
const passo = (d, step, dir) => { if (step === 'dia') return addD(d, dir); if (step === 'sem') return addD(d, 7 * dir); const [y, m] = d.split('-').map(Number); const dt = new Date(y, m - 1 + dir, 1); return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-01`; };
const perCtl = (step) => `<div class="pc"><button class="btn s" data-pd="-1" data-step="${step}" aria-label="Período anterior">${ic('chev', 16)}</button><input type="date" id="pdia" value="${UI.dia}" aria-label="Data de referência"><button class="btn s" data-pd="1" data-step="${step}" aria-label="Próximo período"><span style="display:inline-flex;transform:rotate(180deg)">${ic('chev', 16)}</span></button></div>`;

function periodo(vis, d) {
  let per, title;
  if (vis === 'dia') { per = [d]; title = `${WD[dow(d)]} ${fdy(d)}`; }
  else if (vis === 'sem') { const i0 = addD(d, -((dow(d) + 6) % 7)); per = [0, 1, 2, 3, 4, 5, 6].map((i) => addD(i0, i)); title = `Semana de ${fdy(per[0])} a ${fdy(per[6])}`; }
  else if (vis === 'int') { const a = UI.ini || addD(d, -6), b = UI.fim || d; per = []; for (let x = a; x <= b && per.length < 370; x = addD(x, 1)) per.push(x); title = `De ${fdy(a)} a ${fdy(b)}`; }
  else { const [y, m] = d.split('-'); const n = new Date(+y, +m, 0).getDate(); per = Array.from({ length: n }, (_, i) => `${y}-${m}-${String(i + 1).padStart(2, '0')}`); title = MES[+m - 1] + ' de ' + y; }
  return { per, title };
}

export async function paginaProdutividade(ctx) {
  const admin = ctx.perfil.perfil === 'admin';
  try {
    await carregarCadastros(admin);
    if (!UI.dia) { const ds = await datasImportadas(); UI.dia = ds[ds.length - 1] || today(); }
    const { per: full } = periodo(UI.vis, UI.dia);
    await carregarPeriodo(full[0], full[full.length - 1]);
  } catch (e) { return `<div class="card">Não foi possível carregar a produtividade: ${esc(e.message)}</div>`; }

  const d = UI.dia, vis = UI.vis; const { per: fullP, title } = periodo(vis, d);
  const per = fullP.filter((x) => dow(x) !== 0 || R.conf[x]); const imp = per.filter((x) => R.conf[x]);
  const visivel = (a) => !ctx.escopo || (a.equipe || a.eqRef) === ctx.escopo || a.id === ctx.perfil.agente_id;
  // desligado: aparece só nos períodos que começam até a data do desligamento
  const noPeriodo = (a) => a.ativo || (C.deslig[a.id] && fullP[0] <= C.deslig[a.id]);
  const grupos = [
    ...C.equipes.filter((e) => !UI.eq || e.id === UI.eq).map((e) => ({ id: e.id, nome: e.nome, ags: agentes().filter((a) => a.equipe === e.id && noPeriodo(a) && visivel(a)), cl: false })),
    // closers não entram na produtividade (discagens e tempo falado não se aplicam a eles)
  ].filter((g) => g.ags.length);
  let body = '';
  if (vis === 'dia') {
    body = grupos.map((g) => {
      const tot = { t: 0, c: 0, a: 0, d: 0, n: 0 };
      const rows = g.ags.map((a) => {
        const st = dayStatus(d, a);
        if (!st.m) return st.pend && admin
          ? `<tr><td>${agCell(a)}</td><td colspan="6" class="sr">Sem registros · <select data-mk="${d}|${a.id}" aria-label="Motivo" style="min-height:30px;font-size:13px"><option value="">registrar motivo…</option>${MOTIVOS.map((x) => `<option>${x}</option>`).join('')}</select></td></tr>`
          : st.mk && admin && st.s !== 'Desligamento'
            ? `<tr><td>${agCell(a)}</td><td colspan="6" class="sr">Motivo · <select data-mk="${d}|${a.id}" aria-label="Motivo" style="min-height:30px;font-size:13px">${[...new Set([st.s, ...MOTIVOS])].map((x) => `<option ${x === st.s ? 'selected' : ''}>${esc(x)}</option>`).join('')}<option value="__del">Remover motivo</option></select></td></tr>`
            : `<tr class="click" data-pag="${a.id}"><td>${agCell(a)}</td><td colspan="6" class="sr">${esc(st.s)}</td></tr>`;
        const m = st.m; tot.t += m.t; tot.c += m.c; tot.a += m.a; tot.d += m.d; tot.n++;
        return `<tr class="click" data-pag="${a.id}"><td>${agCell(a)}</td><td class="n">${hm(m.t)}</td><td class="n">${nf(m.c)}</td><td class="n">${nf(m.a)}</td><td class="n">${nf(m.d)}</td><td class="n">${m.c ? n1(m.d / m.c) : '—'}</td><td>${g.cl ? '' : ftag(faixa(m.t))}${jusTag(d, a.id, admin)}</td></tr>`;
      }).join('');
      return `<div class="card mb"><div class="row"><h2 style="margin:0">${esc(g.nome)}</h2>${g.cl ? '<span class="sm mut">registros separados das equipes</span>' : ''}<span class="sp"></span><span class="sm mut">${tot.n} de ${g.ags.length} com atividade</span></div><div class="scroll"><table class="t stack" style="margin-top:8px"><thead><tr><th>${g.cl ? 'Closer' : 'Agente'}</th><th class="n">Tempo falado</th><th class="n">Contatos reais</th><th class="n">Atendidas</th><th class="n">Discagens</th><th class="n">Disc./contato</th><th>${g.cl ? '' : 'Faixa'}</th></tr></thead><tbody>${rows}</tbody>
      ${g.cl ? '' : `<tfoot><tr><td>Equipe</td><td class="n">${hm(tot.t)}</td><td class="n">${nf(tot.c)}</td><td class="n">${nf(tot.a)}</td><td class="n">${nf(tot.d)}</td><td class="n">${tot.c ? n1(tot.d / tot.c) : '—'}</td><td class="sm mut">média ${hm(tot.n ? tot.t / tot.n : null)}</td></tr></tfoot>`}</table></div>
      ${g.cl ? '' : (() => { const txt = OBS[d]?.[g.id] || ''; const pode = admin || (ctx.perfil.perfil === 'lider' && ctx.equipeLider === g.id); return pode ? `<form class="form obsd" data-obs="${g.id}" style="margin-top:12px"><label class="f">Observações do dia (faltas, desligamentos, justificativas)<textarea rows="2" name="t" placeholder="Ex.: Fulano faltou (atestado). Ciclano desligado em ${fdy(d)}.">${esc(txt)}</textarea></label><div class="foot" style="margin:0"><button class="btn s">Salvar observação</button></div></form>` : txt ? `<div class="note" style="margin-top:12px;white-space:pre-line"><b>Observações do dia:</b> ${esc(txt)}</div>` : ''; })()}</div>`;
    }).join('');
    if (!R.conf[d]) body = `<div class="card"><div class="empty">${ic('imp', 28)}<br>Nenhum CSV importado para ${WD[dow(d)]} ${fdy(d)}.${admin ? ' <a href="#importacoes">Importar</a>' : ''}</div></div>`;
    else if (admin && R.conf[d].planilha) body += '<p class="sm mut">Dia lançado a partir da planilha antiga de produtividade (sem CSV): os totais por agente são os da planilha.</p>';
    else if (admin) {
      const c = R.conf[d];
      body += `<div class="card"><div class="row"><h2 style="margin:0">Conferência da apuração de ${fdy(d)}</h2><span class="sp"></span>${c.an ? '<a href="#alertas" class="btn s">Ver ramais em análise</a>' : ''}</div>
      <div class="kpis" style="margin:14px 0 0;grid-template-columns:repeat(auto-fit,minmax(8.5em,1fr))">${[['Registros no dia', c.orig], ['Agentes', c.atr], ['Closers', c.cl], ['Ramais em análise', c.an], ['Discador sem ramal', c.sr], ['Internas', c.int]].map(([l, v]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${nf(v)}</div></div>`).join('')}${c.js ? `<div class="kpi"><div class="l">Justificados</div><div class="v">${nf(c.js)}</div></div>` : ''}</div>
      <p class="sm mut" style="margin:10px 0 0">Disc./contato é uma média agregada do dia. Não indica quantas vezes cada lead foi chamado.</p></div>`;
    }
  } else if (UI.modo === 'total') {
    body = grupos.map((g) => {
      const T = { t: 0, c: 0, a: 0, d: 0, n: 0 };
      const rows = g.ags.map((a) => {
        const t = soma([a.id], per); const sr = per.filter((x) => R.conf[x] && !R.M[x]?.[a.id] && dow(x) !== 0).length;
        T.t += t.t; T.c += t.c; T.a += t.a; T.d += t.d; T.n += t.n;
        return t.n ? `<tr class="click" data-pag="${a.id}"><td>${agCell(a)}</td><td class="n">${t.n}${sr ? ` <span class="mut sm">(+${sr} sem reg.)</span>` : ''}</td><td class="n">${hm(t.t)}</td><td class="n">${nf(t.c)}</td><td class="n">${nf(t.a)}</td><td class="n">${nf(t.d)}</td><td class="n">${hm(t.t / t.n)}</td><td>${g.cl ? '' : ftag(faixa(t.t / t.n))}</td></tr>`
          : `<tr class="click" data-pag="${a.id}"><td>${agCell(a)}</td><td colspan="7" class="sr">Sem registros no período</td></tr>`;
      }).join('');
      return `<div class="card mb"><h2>${esc(g.nome)}</h2><div class="scroll"><table class="t stack"><thead><tr><th>${g.cl ? 'Closer' : 'Agente'}</th><th class="n">Dias</th><th class="n">Tempo falado</th><th class="n">Contatos reais</th><th class="n">Atendidas</th><th class="n">Discagens</th><th class="n">Média diária</th><th>${g.cl ? '' : 'Faixa'}</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td>Total</td><td class="n">${T.n}</td><td class="n">${hm(T.t)}</td><td class="n">${nf(T.c)}</td><td class="n">${nf(T.a)}</td><td class="n">${nf(T.d)}</td><td class="n">${hm(T.n ? T.t / T.n : null)}</td><td></td></tr></tfoot></table></div></div>`;
    }).join('') + '<p class="sm mut">Média diária e faixa usam só os dias com atividade; dias sem registros não entram como zero.</p>';
  } else {
    const hoje = today();
    const linha = (x, a) => {
      const st = dayStatus(x, a); const dt = `<td class="dtc">${fdy(x)}</td>`;
      if (st.m) return `<tr>${dt}<td class="n">${hm(st.m.t)}</td><td class="n">${nf(st.m.c)}</td><td class="n">${nf(st.m.a)}</td><td class="n">${nf(st.m.d)}</td></tr>`;
      const lab = dow(x) === 0 ? ['Domingo', 'dk'] : st.mk ? [st.s, 'mk'] : x > hoje ? ['—', 'fu'] : !R.conf[x] ? [dow(x) === 6 ? 'Sábado' : 'Sem importação', dow(x) === 6 ? 'dk' : 'fu'] : [st.s, 'mk'];
      return `<tr>${dt}<td colspan="4" class="lab ${lab[1]}">${esc(lab[0])}</td></tr>`;
    };
    const card = (a, gcl) => {
      const t = soma([a.id], fullP);
      return `<div class="card pd"><div class="pdh"><b>${esc(a.nome)}</b><span>${esc(a.ramais.filter((r) => !r.ate).map((r) => r.r).join(' · '))}</span></div><div class="scroll"><table class="t pdt"><thead><tr><th>Data</th><th class="n">Tempo falado</th><th class="n">Contatos reais</th><th class="n">Atendidas</th><th class="n">Discagens</th></tr></thead><tbody>${fullP.map((x) => linha(x, a)).join('')}</tbody>
      <tfoot><tr class="tot"><td>Total</td><td class="n">${t.n ? hm(t.t) : '—'}</td><td class="n">${t.n ? nf(t.c) : '—'}</td><td class="n">${t.n ? nf(t.a) : '—'}</td><td class="n">${t.n ? nf(t.d) : '—'}</td></tr><tr class="med"><td>Média${t.n ? ` <span class="mut sm">(${t.n} dia${t.n > 1 ? 's' : ''})</span>` : ''}</td><td class="n">${t.n ? hm(t.t / t.n) : '—'}</td><td class="n">${t.n ? Math.round(t.c / t.n) : '—'}</td><td class="n">${t.n ? Math.round(t.a / t.n) : '—'}</td><td class="n">${t.n ? Math.round(t.d / t.n) : '—'}</td></tr></tfoot></table></div>${t.n && !gcl ? `<div class="pdf">Faixa pela média: ${ftag(faixa(t.t / t.n))}</div>` : ''}</div>`;
    };
    const lista = grupos.flatMap((g) => g.ags.map((a) => ({ a, cl: g.cl }))); let k = lista.findIndex((x) => x.a.id === UI.pdAg); if (k < 0) k = 0; const cur = lista[k];
    body = lista.length ? `<div class="row mb"><button class="btn s" data-pda="${lista[(k - 1 + lista.length) % lista.length].a.id}">${ic('chev', 16)} Anterior</button><select id="pdag" aria-label="Agente">${grupos.map((g) => `<optgroup label="${esc(g.nome)}">${g.ags.map((a) => `<option value="${a.id}" ${a.id === cur.a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</optgroup>`).join('')}</select><button class="btn s" data-pda="${lista[(k + 1) % lista.length].a.id}">Próximo <span style="display:inline-flex;transform:rotate(180deg)">${ic('chev', 16)}</span></button><span class="sm mut">${k + 1} de ${lista.length}</span></div><div class="pdone">${card(cur.a, cur.cl)}</div>` : '<div class="empty">Nenhum agente.</div>';
  }
  if (!grupos.length) body = '<div class="card"><div class="empty">Nenhum agente cadastrado no seu escopo.</div></div>';
  return `<div class="top"><div><h1>Produtividade</h1><div class="sub">${esc(title)} · ${imp.length} dia${imp.length !== 1 ? 's' : ''} importado${imp.length !== 1 ? 's' : ''}</div></div>
  <div class="ctrls"><div class="seg" id="svis">${[['dia', 'Diário'], ['sem', 'Semanal'], ['mes', 'Mensal'], ['int', 'Intervalo']].map(([k, n]) => `<button data-v="${k}" class="${vis === k ? 'on' : ''}">${n}</button>`).join('')}</div>
  ${vis !== 'dia' ? `<div class="seg" id="smodo">${[['total', 'Total'], ['dia', 'Por dia']].map(([k, n]) => `<button data-v="${k}" class="${UI.modo === k ? 'on' : ''}">${n}</button>`).join('')}</div>` : ''}
  ${vis === 'int' ? `<div class="pc"><input type="date" id="pini" value="${UI.ini || addD(d, -6)}" aria-label="Início"><span class="sm mut">a</span><input type="date" id="pfim" value="${UI.fim || d}" aria-label="Fim"></div>` : perCtl(vis)}
  ${ctx.escopo ? '' : `<select id="peq" aria-label="Grupo"><option value="">Todas as equipes</option>${C.equipes.map((e) => `<option value="${e.id}" ${UI.eq === e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select>`}</div></div>${body}`;
}

export async function paginaImportacoes() {
  const [im, ap, pe, rl] = await Promise.all([
    sb.from('importacoes').select('*').order('criado_em', { ascending: false }).limit(60),
    sb.from('apuracao_dia').select('data, conf'),
    sb.from('apuracao_pendencias').select('data'),
    resumoLeads(),
  ]);
  if (im.error) return `<div class="card">Não foi possível carregar: ${esc(im.error.message)}</div>`;
  const conf = Object.fromEntries((ap.data || []).map((x) => [x.data, x.conf]));
  const pendN = {}; for (const x of pe.data || []) pendN[x.data] = (pendN[x.data] || 0) + 1;
  const fdt = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  return `<div class="top"><div><h1>Importações</h1><div class="sub">Alimentam a produtividade. Aqui você confere se cada leitura foi consolidada e distribuída.</div></div><div class="ctrls"><button class="btn s" id="recalc">Recalcular todas as datas</button></div></div><!--abas-->
  <label class="drop mb" id="drop"><input type="file" id="fcsv" accept=".csv,text/csv" multiple>${ic('imp', 28)}<div class="sora" style="font-size:17px;font-weight:600;margin-top:6px">Enviar CSV da telefonia</div><div class="sm mut">Arraste os arquivos aqui ou clique para escolher.</div></label>
  ${caixaLeads()}${rl}
  <div class="list">${im.data.map((x) => {
    const cs = x.datas.map((d) => conf[d]).filter(Boolean); const tot = cs.reduce((a, c) => a + c.orig, 0), dist = cs.reduce((a, c) => a + c.atr + c.cl, 0), pend = x.datas.reduce((a, d) => a + (pendN[d] || 0), 0); const ok = !pend;
    return `<div class="imp ${ok ? '' : 'pend'}"><div class="imh"><span class="tag ${ok ? 'ok' : 'co'}">${ok ? 'Consolidado' : 'Pendências a confirmar'}</span><b>${esc(x.arquivo)}</b><span class="sm mut">importado em ${fdt(x.criado_em)}</span></div>
    <div class="imn"><div><span>Datas lidas</span><b>${x.datas.map(fdy).join(', ') || '—'}</b></div><div><span>Distribuídos</span><b>${nf(dist)} de ${nf(tot)} registros</b></div><div><span>A confirmar</span><b>${pend ? `${pend} <a href="#alertas">resolver</a>` : 'nenhum'}</b></div></div></div>`;
  }).join('') || '<div class="card"><div class="empty">Nenhuma importação ainda.</div></div>'}</div>`;
}

export async function paginaPendencias() {
  try { await carregarCadastros(true); } catch (e) { return `<div class="card">${esc(e.message)}</div>`; }
  const { data: pe } = await sb.from('apuracao_pendencias').select('*').order('data');
  // agrupa ramais desconhecidos por ramal (várias datas)
  const unk = {}, vin = [];
  for (const p of pe || []) {
    if (p.tipo === 'ramal') { const u = (unk[p.chave] ??= { ramal: p.chave, n: 0, datas: [], usr: new Set() }); u.n += p.dados.n; u.datas.push(p.data); p.dados.usr.forEach((x) => u.usr.add(x)); }
    else vin.push({ ...p.dados, date: p.data });
  }
  // dias importados sem registro e sem motivo (últimos 45 dias)
  const desde = addD(today(), -45);
  const [ap, pd, mk] = await Promise.all([
    sb.from('apuracao_dia').select('data').gte('data', desde),
    todas(() => sb.from('produtividade_dia').select('data, agente_id').gte('data', desde).order('data').order('agente_id')),
    sb.from('marcacoes_dia').select('data, agente_id').gte('data', desde),
  ]);
  const tem = new Set([...pd, ...(mk.data || [])].map((x) => x.data + '|' + x.agente_id));
  const semReg = [], AF = await afastados();   // de férias/afastado não aparece como "sem registro"
  for (const { data: d } of ap.data || []) { if (dow(d) === 0) continue; for (const a of agentes()) if (a.ativo && !tem.has(d + '|' + a.id) && !(AF.has(a.id) && d >= AF.get(a.id).desde)) semReg.push({ d, a }); }
  const optAg = `<optgroup label="Agentes">${agentes().map((a) => `<option value="${a.id}">${esc(a.nome)}</option>`).join('')}</optgroup><optgroup label="Closers">${closers().map((a) => `<option value="${a.id}">${esc(a.nome)}</option>`).join('')}</optgroup>`;
  const it = [];
  for (const p of vin) it.push({ tp: 'Ramal em análise', h: `<b>Ramal ${esc(p.ramal)}</b> aparece como "${esc(p.usr)}" em ${p.n} ligações de ${fdy(p.date)}. ${p.cand ? `Atribuir este ramal a ${esc(AG(p.cand)?.nome || '')}?` : `Esse nome não está cadastrado. Cadastrar como nome alternativo de ${esc(AG(p.titular)?.nome || '')}?`}`, ac: `<button class="btn s p" data-apr="${esc(JSON.stringify(p))}">${p.cand ? 'Atribuir' : 'Cadastrar nome'}</button><button class="btn s" data-rej="${esc(p.k)}" data-dt="${p.date}">Justificar</button>` });
  for (const u of Object.values(unk)) it.push({ tp: 'Ramal em análise', h: `<b>Ramal ${esc(u.ramal)}</b> não está cadastrado: ${u.n} ligações em ${u.datas.map(fdy).join(', ')}${u.usr.size ? ` · Usuário no CSV: ${esc([...u.usr].join(', '))}` : ''}. Atribua a um agente ou closer, ou justifique.`, ac: `<select data-atr="${esc(u.ramal)}" data-desde="${u.datas[0]}" data-datas="${u.datas.join(',')}" aria-label="Atribuir ramal"><option value="">Atribuir a…</option>${optAg}</select><button class="btn s" data-jram="${esc(u.ramal)}" data-datas="${u.datas.join(',')}">Justificar</button>` });
  // agrupa por data: se ninguém trabalhou, pergunta uma vez; senão, um motivo para todos ou um por um
  const porData = {}; for (const x of semReg) (porData[x.d] ??= []).push(x.a);
  const comDado = {}; for (const x of pd) comDado[x.data] = (comDado[x.data] || 0) + 1;
  const opts = `<option value="">Escolher motivo</option>${MOTIVOS.map((x) => `<option>${x}</option>`).join('')}`;
  for (const [d, lista] of Object.entries(porData).sort()) {
    const ids = lista.map((a) => a.id).join(',');
    if (!comDado[d]) it.push({ tp: 'Data sem registros', h: `<b>${WD[dow(d)]} ${fdy(d)}</b>: nenhum agente tem registro nesse dia. Foi folga, feriado ou outro motivo para todos?`, ac: `<select data-mkall="${d}" data-ids="${ids}" aria-label="Motivo para todos">${opts}</select>` });
    else it.push({ tp: 'Sem registros', h: `<b>${WD[dow(d)]} ${fdy(d)}</b>: ${lista.length} agente${lista.length > 1 ? 's' : ''} sem dados.<div class="chips" style="margin-top:8px">${lista.map((a) => `<span class="chip">${esc(a.nome)} <select data-mk="${d}|${a.id}" aria-label="Motivo de ${esc(a.nome)}" style="min-height:26px;font-size:12px;margin-left:4px">${opts}</select></span>`).join('')}</div>`, ac: lista.length > 1 ? `<select data-mkall="${d}" data-ids="${ids}" aria-label="Mesmo motivo para todos"><option value="">Mesmo motivo para todos</option>${MOTIVOS.filter((x) => x !== 'Desligamento').map((x) => `<option>${x}</option>`).join('')}</select>` : '' });
  }
  return `<div class="top"><div><h1>Importações</h1><div class="sub">O que precisa da sua confirmação para a produtividade fechar certo.</div></div></div><!--abas-->
  ${it.length ? `<div class="list">${it.map((x) => `<div class="card"><div class="row" style="align-items:flex-start;gap:14px;flex-wrap:wrap"><span class="tag co">${x.tp}</span><div style="flex:1;min-width:16em">${x.h}</div><div class="row" style="gap:8px">${x.ac}</div></div></div>`).join('')}</div>` : '<div class="card"><div class="empty">Nenhuma pendência. Tudo consolidado.</div></div>'}`;
}

/* vincula ramal sem duplicar: se o agente já tem esse ramal em aberto, só antecipa a data de início */
async function vincularRamal(agId, ramal, desde) {
  const { data: ex } = await sb.from('agente_ramais').select('id, desde').eq('agente_id', agId).eq('ramal', ramal).is('ate', null);
  if (ex?.length) return ex[0].desde <= desde ? { error: null } : sb.from('agente_ramais').update({ desde }).eq('id', ex[0].id);
  return sb.from('agente_ramais').insert({ agente_id: agId, ramal, desde });
}

/* desligamento: inativa o agente e encerra os ramais na data */
async function desligar(id, d) {
  await sb.from('agentes').update({ ativo: false }).eq('id', id);
  await sb.from('agente_ramais').update({ ate: d }).eq('agente_id', id).is('ate', null);
}

/* ---------------- eventos ---------------- */
export async function acoesProdutividade(e, ctx, render) {
  const rota = ctx.rota;
  if (!['produtividade', 'importacoes', 'alertas'].includes(rota)) return;
  const admin = ctx.perfil?.perfil === 'admin';
  const t = e.target;

  if (e.type === 'submit' && t.matches('form.obsd')) {
    e.preventDefault();
    const texto = t.querySelector('textarea').value.trim(), eqId = t.dataset.obs;
    const r = texto ? await sb.from('observacoes_dia').upsert({ data: UI.dia, equipe_id: eqId, texto, por: ctx.perfil.id, em: new Date().toISOString() })
      : await sb.from('observacoes_dia').delete().eq('data', UI.dia).eq('equipe_id', eqId);
    if (r.error) return toast(r.error.message);
    toast('Observação salva.'); return;
  }
  if (e.type === 'change') {
    if (t.id === 'pdia' && t.value) { UI.dia = t.value; return render(); }
    if (t.id === 'peq') { UI.eq = t.value; return render(); }
    if (t.id === 'pdag') { UI.pdAg = t.value; return render(); }
    if (t.id === 'pini') { UI.ini = t.value; return render(); }
    if (t.id === 'pfim') { UI.fim = t.value; return render(); }
    if (!admin) return;
    if (t.id === 'fcsv') return importar([...t.files], render);
    if (t.id === 'fleads') { const f = t.files[0]; t.value = ''; if (f) return importarLeads(f, render); return; }
    if (t.dataset.mkall && t.value) {
      const d = t.dataset.mkall, ids = t.dataset.ids.split(',');
      limparAfastados(); const { error } = await sb.from('marcacoes_dia').upsert(ids.map((id) => ({ data: d, agente_id: id, status: t.value })));
      if (error) return toast(error.message);
      if (t.value === 'Desligamento') for (const id of ids) await desligar(id, d);
      toast(`${fdy(d)}: "${t.value}" registrado para ${ids.length} agente${ids.length > 1 ? 's' : ''}.`); return render();
    }
    if (t.dataset.mk && t.value === '__del') {
      const [d, id] = t.dataset.mk.split('|');
      if (!confirm(`Remover o motivo de ${AG(id)?.nome} em ${fdy(d)}?`)) return render();
      limparAfastados(); const { error } = await sb.from('marcacoes_dia').delete().eq('data', d).eq('agente_id', id);
      if (error) return toast(error.message);
      toast('Motivo removido.'); return render();
    }
    if (t.dataset.mk && t.value) {
      const [d, id] = t.dataset.mk.split('|');
      limparAfastados(); const { error } = await sb.from('marcacoes_dia').upsert({ data: d, agente_id: id, status: t.value });
      if (error) return toast(error.message);
      if (t.value === 'Desligamento') { await desligar(id, d); toast(`${AG(id)?.nome}: desligado em ${fdy(d)}. Sai da produtividade a partir daí.`); return render(); }
      toast(`${AG(id)?.nome}: ${fdy(d)} registrado como "${t.value}".`); return render();
    }
    if (t.dataset.atr && t.value) {
      const r = t.dataset.atr, a = AG(t.value);
      const { error } = await vincularRamal(a.id, r, t.dataset.desde);
      if (error) return toast(error.message);
      toast(`Ramal ${r} atribuído a ${a.nome}. Recalculando…`);
      try { await reapurar(t.dataset.datas.split(','), false); } catch (er) { return toast(er.message); }
      toast(`Ramal ${r} atribuído a ${a.nome}. Indicadores recalculados.`); return render();
    }
    return;
  }

  if (e.type === 'click') {
    const b = t.closest('button,[data-pag]');
    if (!b) return;
    if (b.dataset.jus && admin) { const [d, id] = b.dataset.jus.split('|'); return formJus(d, id, render); }
    const seg = b.closest('.seg');
    if (seg && b.dataset.v) { if (seg.id === 'svis') UI.vis = b.dataset.v; else if (seg.id === 'smodo') UI.modo = b.dataset.v; else return; return render(); }
    if (b.dataset.pd) { UI.dia = passo(UI.dia, b.dataset.step, +b.dataset.pd); return render(); }
    if (b.dataset.pda) { UI.pdAg = b.dataset.pda; return render(); }
    if (b.dataset.pag) { FA.id = b.dataset.pag; FA.mes = (UI.dia || today()).slice(0, 7); location.hash = 'agente'; return; }
    if (!admin) return;
    if (b.id === 'recalc') {
      b.disabled = true; b.textContent = 'Recalculando…';
      try { await recalcularTudo(); }
      catch (er) { toast(er.message); return render(); }
      toast('Apuração refeita com os cadastros atuais.'); return render();
    }
    if (b.dataset.apr) {
      const p = JSON.parse(b.dataset.apr);
      const r = p.cand
        ? await vincularRamal(p.cand, p.ramal, p.date)
        : await sb.from('agente_nomes').insert({ agente_id: p.titular, nome: p.usr });
      if (r.error) return toast(r.error.message);
      try { await reapurar([p.date], false); } catch (er) { return toast(er.message); }
      toast(p.cand ? `Ramal ${p.ramal} atribuído a ${AG(p.cand)?.nome}. Indicadores recalculados.` : `"${p.usr}" cadastrado como nome alternativo de ${AG(p.titular)?.nome}.`);
      return render();
    }
    if (b.dataset.rej || b.dataset.jram) {
      const ramal = b.dataset.jram, chave = b.dataset.rej, datas = (b.dataset.datas || b.dataset.dt || '').split(',').filter(Boolean);
      modal(`<h2>${ramal ? 'Justificar ramal ' + esc(ramal) : 'Justificar'}</h2>${ramal ? '<p class="sm mut">As ligações deste ramal ficam fora da produtividade, com o motivo registrado.</p>' : ''}<form class="form" id="fj"><label class="f">Motivo<input type="text" id="jm" required></label><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
      $('#fj').addEventListener('submit', async (ev) => {
        ev.preventDefault(); const motivo = $('#jm').value.trim();
        const r = ramal ? await sb.from('ramais_justificados').upsert({ ramal, motivo }) : await sb.from('vinculos_justificados').upsert({ chave, motivo });
        if (r.error) return toast(r.error.message);
        closeM();
        try { await reapurar(datas, false); } catch (er) { return toast(er.message); }
        toast(ramal ? `Ramal ${ramal} justificado.` : 'Justificado.'); render();
      });
    }
  }
}

/* arrastar e soltar CSV */
export function ligarArrastar(ctx, render) {
  const app = document.getElementById('app');
  app.addEventListener('dragover', (e) => { const l = e.target.closest('#dropl'); if (l) { e.preventDefault(); l.classList.add('over'); return; } const d = e.target.closest('#drop'); if (d) { e.preventDefault(); d.classList.add('over'); } });
  app.addEventListener('dragleave', (e) => { e.target.closest('#drop')?.classList.remove('over'); e.target.closest('#dropl')?.classList.remove('over'); });
  app.addEventListener('drop', (e) => { const l = e.target.closest('#dropl'); if (l && ctx.perfil?.perfil === 'admin') { e.preventDefault(); l.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) importarLeads(f, render); return; } const d = e.target.closest('#drop'); if (d && ctx.perfil?.perfil === 'admin') { e.preventDefault(); importar([...e.dataTransfer.files], render); } });
}
