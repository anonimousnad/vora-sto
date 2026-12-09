/* Leads do Master: importação do PDF ou CSV (diário ou semanal). O arquivo é lido no navegador e só a contagem
   por agente e dia vai para o banco; nenhuma outra coluna (dados de cliente) sai do computador. */
import { sb, tudo } from '../sb.js';
import { $, esc, fdy, nf, toast, modal, closeM } from '../ui.js';
import { aviso } from '../avisos.js';

const N = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

/* leads importados no mês: { agente_id: qtd } ou null se o mês não tem importação (aí vale a planilha) */
export function leadsPorAgente(linhas, mes) {
  const l = (linhas || []).filter((x) => String(x.data).slice(0, 7) === mes);
  if (!l.length) return null;
  const m = {}; for (const x of l) m[x.agente_id] = (m[x.agente_id] || 0) + x.qtd; return m;
}

export const caixaLeads = () => `<label class="drop mb" id="dropl"><input type="file" id="fleads" accept=".pdf,application/pdf,.csv,text/csv">
  <div class="sora" style="font-size:17px;font-weight:600">Enviar relatório de leads do Master (PDF ou CSV)</div><div class="sm mut">Só a quantidade de leads por agente e dia é guardada.</div></label>`;

function lerCSV(t) {
  t = t.replace(/^﻿/, '');
  const prim = t.split(/\r?\n/)[0] || '', sep = (prim.match(/;/g) || []).length > (prim.match(/,/g) || []).length ? ';' : (prim.includes('\t') ? '\t' : ',');
  const out = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === sep) { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some((x) => x.trim())) out.push(row); row = []; } else f += c;
  }
  row.push(f); if (row.some((x) => x.trim())) out.push(row);
  return out;
}
/* PDF com tabela: lê o texto no navegador e remonta linhas e colunas pela posição na página.
   As colunas saem do cabeçalho (a linha com mais itens no começo); cabeçalhos repetidos em cada página são ignorados. */
async function linhasPDF(file) {
  const pdfjs = await import('pdfjs-dist');
  const w = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = w.default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let dataRel = null;
  try { const md = await doc.getMetadata(); const m = String(md.info?.CreationDate || '').match(/D:(\d{4})(\d{2})(\d{2})/); if (m) dataRel = `${m[1]}-${m[2]}-${m[3]}`; } catch { /* sem metadados */ }
  const linhas = [];
  for (let pg = 1; pg <= doc.numPages; pg++) {
    const page = await doc.getPage(pg), tc = await page.getTextContent();
    const itens = tc.items.filter((i) => i.str && i.str.trim()).map((i) => ({ x: i.transform[4], y: Math.round(i.transform[5]), w: i.width, s: i.str.trim() }));
    itens.sort((a, b) => b.y - a.y || a.x - b.x);
    let atual = null;
    for (const it of itens) {
      if (!atual || Math.abs(atual.y - it.y) > 3) { atual = { y: it.y, pg, itens: [] }; linhas.push(atual); }
      atual.itens.push(it);
    }
  }
  linhas.dataRel = dataRel;
  return linhas;
}

/* Relatório "Desempenho" do Master CRM: blocos por equipe, cada agente numa linha com o avatar (iniciais),
   o nome e os números. Lê só o nome e a coluna RECEBIDOS do bloco (a posição do título diz qual número é),
   ignorando cartões de resumo, menu lateral, títulos de equipe e rodapé. O período vem do próprio relatório. */
function lerMaster(linhas) {
  const todos = linhas.flatMap((l) => l.itens.map((i) => i.s)).join(' \n ');
  if (!/RECEBIDOS/.test(N(todos))) return null;
  const br = (d) => d.split('/').reverse().join('-');
  let ini = null, fim = null, m = todos.match(/(\d{2}\/\d{2}\/\d{4})\s*a\s*(\d{2}\/\d{2}\/\d{4})/);
  if (m) { ini = br(m[1]); fim = br(m[2]); }
  else if ((m = todos.match(/de=(\d{4}-\d{2}-\d{2})&\w+=(\d{4}-\d{2}-\d{2})/))) { ini = m[1]; fim = m[2]; }
  // vale a soma das linhas dos agentes; o total do cartão "Leads recebidos" não é usado
  let total = null;
  for (const l of linhas) { const t = l.itens.find((i) => N(i.s) === 'LEADS RECEBIDOS'); if (!t) continue;
    const v = linhas.filter((x) => x.pg === l.pg && x.y < l.y && x.y > l.y - 40).flatMap((x) => x.itens).find((i) => Math.abs(i.x - t.x) < 6 && /^\d[\d.]*$/.test(i.s));
    if (v) { total = +v.s.replace(/\./g, ''); break; } }
  let col = null; const out = [];
  for (const l of linhas) {
    const it = l.itens.slice().sort((a, b) => a.x - b.x);
    const rec = it.find((i) => N(i.s) === 'RECEBIDOS');
    if (rec) { const prox = it.filter((i) => i.x > rec.x + 5).map((i) => i.x); col = { de: rec.x - 15, ate: prox.length ? Math.min(...prox) - 5 : rec.x + 80 }; continue; }
    if (!col) continue;
    const k = it.findIndex((i, j) => /^[A-ZÀ-Ý]{1,3}$/.test(i.s) && it[j + 1] && /[a-zà-ÿ]/.test(it[j + 1].s));
    if (k < 0) continue;
    const nome = it[k + 1].s, v = it.find((i) => i.x >= col.de && i.x < col.ate && i.x > it[k + 1].x);
    if (!v) continue;
    const t = v.s.trim(); let n;
    if (/^[-—–]$/.test(t)) n = 0; else if (/^\d[\d.]*$/.test(t)) n = +t.replace(/\./g, ''); else continue;
    out.push({ nome, n });
  }
  return out.length ? { ini, fim, total, linhas: out } : null;
}

async function lerPDF(file) {
  const linhas = await linhasPDF(file), dataRel = linhas.dataRel;
  if (!linhas.length) return [];
  // cabeçalho: entre as primeiras linhas, a que tem palavras de título; senão a com mais itens
  const prim = linhas.slice(0, 15);
  const titAg = (l) => l.itens.some((i) => /^(AGENTE|RESPONSAVEL|VENDEDOR|OPERADOR|USUARIO|ATENDENTE|CONSULTOR)/.test(N(i.s)));
  let cab = prim.find((l) => titAg(l) && l.itens.some((i) => /DATA|ENVIO|CRIAD|RECEBIDOS|LEADS|QTD|QUANTIDADE/.test(N(i.s))))
    || prim.find(titAg) || prim.reduce((m, l) => (l.itens.length > m.itens.length ? l : m), prim[0]);
  // junta pedaços do mesmo título que vêm separados (ex.: "Data de" + "envio")
  const cols = []; for (const i of cab.itens.slice().sort((a, b) => a.x - b.x)) { const u = cols[cols.length - 1]; if (u && i.x - (u.x + u.w) < 4) { u.s += ' ' + i.s; u.w = i.x + i.w - u.x; } else cols.push({ ...i }); }
  const cabTxt = cols.map((c) => N(c.s)).join('|');
  const out = [cols.map((c) => c.s)]; out.dataRel = dataRel;
  const titulos = new Set(cols.map((c) => N(c.s)));
  const semSigla = (t) => t.replace(/^[A-ZÀ-Ý]{1,3}\s+(?=[A-ZÀ-Ý][a-zà-ÿ])/, '');   // tira as iniciais do avatar ("AB Ana Beatriz" vira "Ana Beatriz")
  for (const l of linhas.slice(linhas.indexOf(cab) + 1)) {
    const cel = cols.map(() => []);
    for (const i of l.itens) {
      if (i.x < cols[0].x - 40) continue;                        // menu lateral da página
      if (i.x > cols[cols.length - 1].x + cols[cols.length - 1].w + 120) continue;
      let k = 0; for (let c = 0; c < cols.length; c++) if (i.x + 2 >= cols[c].x - 1) k = c; // última coluna que começa antes do item
      // item que começa antes da 1ª coluna ou entre duas: vai para a coluna mais próxima
      if (i.x < cols[0].x - 1) k = 0;
      cel[k].push(i.s);
    }
    const r = cel.map((c) => semSigla(c.join(' ').trim()));
    if (r.filter(Boolean).length < 2) continue;                 // rodapé, número de página, totais soltos
    if (titulos.has(N(r[0]))) continue;                         // cabeçalho repetido (de outra equipe ou página)
    if (r.map(N).join('|') === cabTxt) continue;               // cabeçalho repetido
    out.push(r);
  }
  return out;
}

function dataDoNome(nome) {
  const n = String(nome).replace(/\.[a-z]+$/i, '');
  let m = n.match(/(20\d{2})[-_. ]?(\d{2})[-_. ]?(\d{2})/); if (m && +m[2] <= 12 && +m[3] <= 31) return `${m[1]}-${m[2]}-${m[3]}`;
  m = n.match(/(\d{1,2})[-_. ](\d{1,2})[-_. ](20\d{2}|\d{2})(?!\d)/); if (m && +m[2] <= 12 && +m[1] <= 31) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = n.match(/(?<!\d)(\d{2})(\d{2})(20\d{2})(?!\d)/); if (m && +m[2] <= 12 && +m[1] <= 31) return `${m[3]}-${m[2]}-${m[1]}`;
  m = n.match(/(?<!\d)(\d{1,2})[-_.](\d{1,2})(?![\d])/);   // sem ano (ex.: "01.12"): ano atual, ou o anterior se o mês ainda não chegou
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) { const h = new Date(); const y = +m[2] > h.getMonth() + 1 ? h.getFullYear() - 1 : h.getFullYear(); return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return null;
}

function dataDe(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return null;
}
const adivinha = (cab, re) => cab.findIndex((h) => re.test(N(h)));

export async function importarLeads(file, render) {
  const pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  if (!pdf && !/\.csv$/i.test(file.name)) return toast('Envie o relatório em PDF ou CSV.');
  if (pdf) {
    let L, M; try { L = await linhasPDF(file); M = lerMaster(L); } catch (e) { return toast('Não foi possível ler o arquivo: ' + e.message); }
    if (M) return importarMaster(M, file.name, L.dataRel, render);
  }
  let rows;
  try { rows = pdf ? await lerPDF(file) : lerCSV(await file.text()); } catch (e) { return toast('Não foi possível ler o arquivo: ' + e.message); }
  if (rows.length < 2) return toast(pdf ? 'Não encontrei uma tabela neste PDF. Se ele for uma imagem escaneada, peça a versão em CSV.' : 'O arquivo está vazio.');
  const cab = rows[0].map((h) => h.trim()), corpo = rows.slice(1);
  const [ag, an] = await Promise.all([sb.from('agentes').select('id, nome, ativo').eq('papel', 'agente'), sb.from('agente_nomes').select('agente_id, nome')]);
  const nomes = {}; for (const a of ag.data || []) nomes[N(a.nome)] = a.id; for (const x of an.data || []) nomes[N(x.nome)] ??= x.agente_id;
  const achar = (v) => { const n = N(v); if (!n) return null; if (nomes[n]) return nomes[n]; const k = Object.keys(nomes).filter((x) => x.split(' ')[0] === n.split(' ')[0]); return k.length === 1 ? nomes[k[0]] : null; };
  const ex = (i) => corpo.slice(0, 3).map((r) => r[i]).filter(Boolean).map((x) => String(x).slice(0, 22)).join(' · ');
  const opt = (sel, vazio) => `${vazio ? `<option value="-1">${vazio}</option>` : ''}${cab.map((h, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(h || 'coluna ' + (i + 1))}</option>`).join('')}`;
  // palpites pelos títulos; por conteúdo: a coluna com nomes de agentes conhecidos e a coluna com datas
  let iAg = adivinha(cab, /AGENTE|RESPONSAVEL|VENDEDOR|OPERADOR|USUARIO|ATENDENTE|CONSULTOR/);
  if (iAg < 0) iAg = cab.findIndex((_, i) => corpo.slice(0, 30).filter((r) => achar(r[i])).length >= 3);
  let iDt = adivinha(cab, /^DATA|DATA DE|DATA DO|ENVIO|CRIAD|CADASTR/);
  if (iDt < 0) iDt = cab.findIndex((_, i) => corpo.slice(0, 10).every((r) => dataDe(r[i])));
  const iQt = adivinha(cab, /^QTD|QUANTIDADE|^TOTAL|^LEADS$|NUMERO DE LEADS|RECEBIDOS/);
  const hoje = new Date().toLocaleDateString('sv');
  // data do relatório: a que vem no nome do arquivo; senão, a data em que o PDF foi gerado
  const dNome = dataDoNome(file.name); if (dNome) rows.dataRel = dNome;
  // relatório Desempenho do Master: agente + recebidos, sem coluna de data — não precisa escolher nada
  const padrao = iAg >= 0 && iQt >= 0 && iDt < 0 && /RECEBIDOS/.test(N(cab[iQt]));
  modal(`<h2>Leads do Master</h2><p class="sm mut" style="margin-top:0">${esc(file.name)} · ${padrao ? 'Confira o resumo e importe.' : `${nf(corpo.length)} linhas. Diga ao sistema onde está cada informação.`}</p>
    <form class="form" id="flm">
      ${padrao ? `<div class="note sm">Lendo <b>${esc(cab[iAg])}</b> e <b>${esc(cab[iQt])}</b> (acumulado do mês).</div>` : ''}
      <details ${padrao ? '' : 'open'} class="lmcols"><summary class="sm mut" style="cursor:pointer">${padrao ? 'Trocar colunas' : 'Colunas do arquivo'}</summary>
      <label class="f">Coluna do agente<select id="lmag">${opt(iAg, 'Escolha')}</select><small class="mut" id="lmag2"></small></label>
      <label class="f">Coluna da data<select id="lmdt"><option value="-2" ${iDt < 0 ? 'selected' : ''}>Não tem: é o acumulado do mês até a data do relatório</option>${opt(iDt).replace(/<option value="-1">[^<]*<\/option>/, '')}</select><small class="mut" id="lmdt2"></small></label>
      <label class="f">Coluna da quantidade<select id="lmqt">${opt(iQt, 'Não tem: cada linha é um lead')}</select><small class="mut" id="lmqt2"></small></label>
      </details>
      <label class="f" id="lmdrw">Data do relatório<input type="date" id="lmdr" value="${rows.dataRel || hoje}" max="${hoje}"><small class="mut">${dNome ? 'Tirada do nome do arquivo. ' : ''}O total de cada agente é o acumulado do mês até esta data; o sistema guarda a diferença em relação ao relatório anterior.</small></label>
      <div id="lmprev"></div>
      <div class="err" id="lmerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Importar</button></div></form>`, true);
  const mapa = {}; let agg = null;
  const calc = () => {
    const a = +$('#lmag').value, d = +$('#lmdt').value, q = +$('#lmqt').value, acum = d === -2, dr = $('#lmdr').value;
    $('#lmdrw').style.display = acum ? '' : 'none';
    $('#lmag2').textContent = a >= 0 ? 'Ex.: ' + ex(a) : ''; $('#lmdt2').textContent = d >= 0 ? 'Ex.: ' + ex(d) : ''; $('#lmqt2').textContent = q >= 0 ? 'Ex.: ' + ex(q) : '';
    if (a < 0 || d === -1 || (acum && !dr)) { $('#lmprev').innerHTML = ''; agg = null; return; }
    const tot = {}, semAg = {}, datas = new Set(); let semData = 0;
    for (const r of corpo) {
      const nome = String(r[a] || '').trim(); if (!nome) continue;
      const dt = acum ? dr : dataDe(r[d]); if (!dt) { semData++; continue; }
      let n = 1;
      if (q >= 0) { const t = String(r[q] || '').trim(); if (!t) continue; if (/^[-—–]$/.test(t)) n = 0; else { n = Math.round(+t.replace(/\./g, '').replace(',', '.')); if (isNaN(n)) continue; } }
      const id = mapa[N(nome)] || achar(nome);
      if (!id) { semAg[nome] = (semAg[nome] || 0) + n; continue; }
      datas.add(dt); const k = dt + '|' + id; tot[k] = (tot[k] || 0) + n;
    }
    agg = { tot, datas: [...datas].sort(), acum, semAg };
    const porAg = {}; for (const [k, n] of Object.entries(tot)) { const id = k.split('|')[1]; porAg[id] = (porAg[id] || 0) + n; }
    const nomeDe = (id) => (ag.data || []).find((x) => x.id === id)?.nome || '';
    const soma = Object.values(porAg).reduce((s, n) => s + n, 0);
    $('#lmprev').innerHTML = `<div class="note"><b>${nf(soma)} leads</b> para ${Object.keys(porAg).length} agentes${acum ? `, acumulado do mês até ${fdy(dr)}` : agg.datas.length ? `, de ${fdy(agg.datas[0])} a ${fdy(agg.datas[agg.datas.length - 1])}` : ''}.${semData ? ` ${semData} linhas sem data válida ficaram de fora.` : ''}
      <div class="sm" style="margin-top:6px">${Object.entries(porAg).sort((x, y) => y[1] - x[1]).map(([id, n]) => `${esc(nomeDe(id))} ${n}`).join(' · ')}</div></div>
      ${Object.keys(semAg).length ? `<div class="lbl" style="margin-top:10px">Nomes que o sistema não reconheceu</div>${Object.entries(semAg).map(([nm, n]) => `<div class="row" style="gap:8px;margin-top:6px"><span class="sm" style="flex:1">${esc(nm)} <span class="mut">(${n})</span></span><select data-lmmap="${esc(N(nm))}" style="max-width:220px"><option value="">Ignorar</option>${(ag.data || []).filter((x) => x.ativo).map((x) => `<option value="${x.id}">${esc(x.nome)}</option>`).join('')}</select></div>`).join('')}<p class="sm mut">Os nomes que você ligar a um agente ficam guardados como outro nome dele para as próximas importações.</p>` : ''}
      <p class="sm mut">${acum ? 'Se já houver um relatório mais recente deste mês importado, os dias depois desta data são refeitos.' : 'Os dias do arquivo substituem o que já tinha sido importado para esses dias.'}</p>`;
  };
  $('#flm').addEventListener('input', (ev) => { if (ev.target.id === 'lmdr') calc(); });
  $('#flm').addEventListener('change', (ev) => { const m = ev.target.dataset.lmmap; if (m != null) { if (ev.target.value) mapa[m] = ev.target.value; else delete mapa[m]; } calc(); });
  calc();
  const auto = padrao && agg && agg.datas.length;
  if (auto) $('#ov').style.visibility = 'hidden';   // relatório do Master: lê e importa sozinho
  $('#flm').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#lmerr');
    const mostrar = () => { $('#ov').style.visibility = ''; };
    $('#ov').style.visibility = '';
    if (!agg) return (err.textContent = 'Escolha a coluna do agente e a da data.');
    if (!agg.datas.length) return (err.textContent = 'Nenhuma linha com agente reconhecido e data válida.');
    let linhas;
    if (agg.acum) {
      // acumulado do mês: guarda no dia do relatório a diferença para o que já estava importado antes dele
      const D = agg.datas[0], ini = D.slice(0, 8) + '01', ids = Object.keys(agg.tot).map((k) => k.split('|')[1]);
      const { data: antes, error: e1 } = await tudo(() => sb.from('leads_dia').select('agente_id, data, qtd').gte('data', ini).lt('data', D).in('agente_id', ids).order('data').order('agente_id'));
      if (e1) return (err.textContent = e1.message);
      const somaAntes = {}; for (const x of antes || []) somaAntes[x.agente_id] = (somaAntes[x.agente_id] || 0) + x.qtd;
      const refazer = ids.filter((id) => agg.tot[D + '|' + id] < (somaAntes[id] || 0));   // total menor que o já importado: refaz o mês desse agente
      const del = await sb.from('leads_dia').delete().gte('data', D).lte('data', D.slice(0, 8) + '31').in('agente_id', ids); if (del.error) return (err.textContent = del.error.message);
      if (refazer.length) { const d2 = await sb.from('leads_dia').delete().gte('data', ini).lt('data', D).in('agente_id', refazer); if (d2.error) return (err.textContent = d2.error.message); }
      linhas = ids.map((id) => ({ data: D, agente_id: id, qtd: refazer.includes(id) ? agg.tot[D + '|' + id] : agg.tot[D + '|' + id] - (somaAntes[id] || 0) }));
    } else {
      const del = await sb.from('leads_dia').delete().in('data', agg.datas); if (del.error) return (err.textContent = del.error.message);
      linhas = Object.entries(agg.tot).map(([k, n]) => { const [data, agente_id] = k.split('|'); return { data, agente_id, qtd: n }; });
    }
    const ins = await sb.from('leads_dia').insert(linhas); if (ins.error) return (err.textContent = ins.error.message);
    const novos = Object.entries(mapa).map(([nome, agente_id]) => ({ agente_id, nome: corpo.map((r) => String(r[+$('#lmag').value] || '').trim()).find((x) => N(x) === nome) || nome }));
    if (novos.length) await sb.from('agente_nomes').insert(novos);
    $('#ov').style.visibility = '';
    const ign = Object.keys(agg.semAg || {});
    if (ign.length) aviso(`${ign.length} nome${ign.length > 1 ? 's' : ''} do relatório sem agente no sistema`, `Ficaram de fora: ${ign.join(', ')}. Cadastre como outro nome do agente e envie o relatório de novo.`, 'configuracoes');
    closeM(); toast(agg.acum ? `Leads do mês atualizados até ${fdy(agg.datas[0])}.` : `Leads importados: ${nf(linhas.reduce((s, x) => s + x.qtd, 0))} em ${agg.datas.length} dia${agg.datas.length > 1 ? 's' : ''}.`); render();
  });
  if (auto) $('#flm').requestSubmit();
}

/* grava o relatório do Master: período de um dia = leads daquele dia; período desde o dia 1 = acumulado do mês */
async function importarMaster(M, nomeArq, dataPdf, render) {
  const [ag, an] = await Promise.all([sb.from('agentes').select('id, nome').eq('papel', 'agente'), sb.from('agente_nomes').select('agente_id, nome')]);
  if (ag.error) return toast(ag.error.message);
  const nomes = {}; for (const a of ag.data || []) nomes[N(a.nome)] = a.id; for (const x of an.data || []) nomes[N(x.nome)] ??= x.agente_id;
  const achar = (v) => { const n = N(v); if (nomes[n]) return nomes[n]; const k = Object.keys(nomes).filter((x) => x.split(' ')[0] === n.split(' ')[0] && x.split(' ').slice(-1)[0] === n.split(' ').slice(-1)[0]); return k.length === 1 ? nomes[k[0]] : null; };
  // sem período no relatório: é o acumulado do mês até a data do nome do arquivo (ou de quando o PDF foi gerado)
  const semPer = !M.ini, dRef = dataDoNome(nomeArq) || dataPdf;
  const ini = semPer ? (dRef ? dRef.slice(0, 8) + '01' : null) : M.ini, fim = semPer ? dRef : M.fim;
  if (!ini || !fim) return toast('Não encontrei a data do relatório.');
  const dia = ini === fim, acum = !dia && ini.slice(8) === '01' && ini.slice(0, 7) === fim.slice(0, 7);
  const D = fim, tot = {}, fora = [];
  for (const x of M.linhas) { const id = achar(x.nome); if (id) tot[id] = (tot[id] || 0) + x.n; else fora.push(x.nome); }
  const ids = Object.keys(tot); if (!ids.length) return toast('Nenhum agente do relatório foi reconhecido.');
  let linhas;
  if (acum) {
    const mIni = D.slice(0, 8) + '01';
    const { data: antes, error: e1 } = await tudo(() => sb.from('leads_dia').select('agente_id, qtd').gte('data', mIni).lt('data', D).in('agente_id', ids).order('data').order('agente_id')); if (e1) return toast(e1.message);
    const sa = {}; for (const x of antes || []) sa[x.agente_id] = (sa[x.agente_id] || 0) + x.qtd;
    const refazer = ids.filter((id) => tot[id] < (sa[id] || 0));
    const d1 = await sb.from('leads_dia').delete().gte('data', D).lte('data', D.slice(0, 8) + '31').in('agente_id', ids); if (d1.error) return toast(d1.error.message);
    if (refazer.length) { const d2 = await sb.from('leads_dia').delete().gte('data', mIni).lt('data', D).in('agente_id', refazer); if (d2.error) return toast(d2.error.message); }
    linhas = ids.map((id) => ({ data: D, agente_id: id, qtd: refazer.includes(id) ? tot[id] : tot[id] - (sa[id] || 0) }));
  } else {
    const d1 = await sb.from('leads_dia').delete().eq('data', D).in('agente_id', ids); if (d1.error) return toast(d1.error.message);
    linhas = ids.map((id) => ({ data: D, agente_id: id, qtd: tot[id] }));
  }
  const ins = await sb.from('leads_dia').insert(linhas); if (ins.error) return toast(ins.error.message);
  const soma = Object.values(tot).reduce((a, b) => a + b, 0);
  if (fora.length) aviso(`${fora.length} nome${fora.length > 1 ? 's' : ''} do relatório sem agente no sistema`, `Ficaram de fora: ${fora.join(', ')}. Cadastre como outro nome do agente e envie o relatório de novo.`, 'configuracoes');
  toast(dia ? `Leads de ${fdy(D)}: ${nf(soma)} para ${ids.length} agentes.` : acum ? `Leads do mês atualizados até ${fdy(D)}: ${nf(soma)}.` : `Leads de ${fdy(ini)} a ${fdy(fim)} (${nf(soma)}) gravados em ${fdy(D)}.`);
  render();
}

export async function resumoLeads() {
  const { data: u } = await sb.from('leads_dia').select('data').order('data', { ascending: false }).limit(1);
  if (!u?.length) return '';
  const desde = new Date(new Date(u[0].data + 'T12:00:00').getTime() - 14 * 864e5).toLocaleDateString('sv');
  const { data } = await tudo(() => sb.from('leads_dia').select('data, qtd, importado_em').gte('data', desde).order('data', { ascending: false }).order('agente_id'));
  if (!data?.length) return '';
  const ult = data[0].data, porDia = {}; for (const x of data) porDia[x.data] = (porDia[x.data] || 0) + x.qtd;
  const dias = Object.keys(porDia).slice(0, 7);
  return `<div class="card mb"><div class="row"><h2 style="margin:0">Leads do Master</h2><span class="sp"></span><span class="sm mut">último dia importado: ${fdy(ult)}</span></div>
    <div class="sm" style="margin-top:8px">${dias.map((d) => `${fdy(d).slice(0, 5)}: <b>${nf(porDia[d])}</b>`).join(' · ')}</div></div>`;
}