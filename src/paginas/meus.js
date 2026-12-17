/* Agente: "Meus feedbacks" e "Minhas ocorrências", em páginas separadas do Meu perfil.
   O agente vê só os próprios: feedbacks já aplicados e ocorrências já decididas (RLS). */
import { sb } from '../sb.js';
import { esc, fdy, modal, MES } from '../ui.js';
import { mostrarFeedback } from './eu.js';

let FB = [], OC = [], ER = [];
const brl = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nomeMes = (iso) => `${MES[+iso.slice(5, 7) - 1]} de ${iso.slice(0, 4)}`;
const porMes = (lst, data) => { const g = {}; for (const x of lst) (g[data(x).slice(0, 7)] ??= []).push(x); return Object.entries(g).sort((a, b) => (a[0] < b[0] ? 1 : -1)); };
const semAgente = '<div class="card"><div class="empty">Sua conta ainda não está ligada a um agente. Fale com o STO.</div></div>';

export async function paginaMeusFeedbacks(ctx) {
  const ag = ctx.perfil.agente_id; if (!ag) return semAgente;
  const { data, error } = await sb.from('feedbacks').select('*').eq('agente_id', ag).eq('status', 'aplicado').order('aplicado_em', { ascending: false }).limit(200);
  if (error) return `<div class="card">Não foi possível carregar: ${esc(error.message)}</div>`;
  FB = data || [];
  const tipo = (f) => f.conteudo?.tipo || f.titulo || 'Feedback', pos = (f) => /positiv/i.test(tipo(f));
  const nPos = FB.filter(pos).length;
  return `<div class="top"><div><h1>Meus feedbacks</h1><div class="sub">Os feedbacks que o seu head aplicou com você. Clique para rever.</div></div></div>
    ${FB.length ? `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))"><div class="kpi hl"><div class="l">Feedbacks</div><div class="v">${FB.length}</div></div><div class="kpi"><div class="l">Positivos</div><div class="v">${nPos}</div></div><div class="kpi"><div class="l">De melhoria</div><div class="v">${FB.length - nPos}</div></div><div class="kpi"><div class="l">Último</div><div class="v" style="font-size:20px">${fdy(FB[0].aplicado_em)}</div></div></div>
      ${porMes(FB, (f) => f.aplicado_em || f.criado_em).map(([m, l]) => `<div class="card mb"><h2>${nomeMes(m)}</h2><div class="list">${l.map((f) => `<button class="li efb" data-mfb="${f.id}"><span class="dot ${pos(f) ? 'k' : ''}"></span><span class="tx"><b class="sm">${esc(tipo(f))}</b>${f.conteudo?.grupo ? ` <span class="tag ln">${f.conteudo.grupo.tipo === 'time' ? 'Alinhamento do time' : 'Em grupo'}</span>` : ''}<span class="sm mut"> · ${fdy(f.aplicado_em)}</span>${f.conteudo?.ideia ? `<div class="sm">${esc(f.conteudo.ideia)}</div>` : ''}</span></button>`).join('')}</div></div>`).join('')}`
      : '<div class="card"><div class="empty">Você ainda não tem feedbacks aplicados.</div></div>'}`;
}

let ABA_OC = 'minhas';
const gtagM = (g) => `<span class="tag ${g === 'LEVE' ? '' : g === 'GRAVE' ? 'co' : 'dk'}">${g === 'MUITO GRAVE' ? 'Muito grave' : g ? g[0] + g.slice(1).toLowerCase() : ''}</span>`;
const capM = (s) => (s ? s[0] + s.slice(1).toLowerCase() : '');
/* catálogo de erros técnicos das ligações: o que é avaliado na auditoria e a gravidade de cada erro */
function catalogoErros() {
  return `<div class="card"><p class="sm mut" style="margin-top:0">O que é avaliado nas auditorias das ligações e a gravidade de cada erro.</p><div class="scroll"><table class="t stack"><thead><tr><th>Categoria</th><th>Erro</th><th>Gravidade</th></tr></thead><tbody>
    ${ER.map((e) => `<tr><td>${esc(capM(e.categoria))}</td><td><b>${esc(e.curto)}</b>${e.texto ? `<div class="sm mut">${esc(e.texto)}</div>` : ''}</td><td>${gtagM(e.gravidade)}</td></tr>`).join('') || '<tr><td colspan="3" class="sr">Catálogo vazio.</td></tr>'}</tbody></table></div></div>`;
}
export async function paginaMinhasOcorrencias(ctx) {
  const ag = ctx.perfil.agente_id;
  const [o, e] = await Promise.all([
    ag ? sb.from('ocorrencias').select('id, tipo, motivo, erro_id, data_auditoria, data_ligacao, providencia, desconto, parcelas, mes_desconto, descricao, aplicada_em').eq('agente_id', ag).order('data_auditoria', { ascending: false }) : Promise.resolve({ data: [] }),
    sb.from('erros_catalogo').select('*').order('id'),
  ]);
  ER = e.data || [];
  const abas = `<div class="tabs" id="tmoc">${[['minhas', 'Minhas ocorrências'], ['erros', 'Erros técnicos']].map(([k, n]) => `<button data-mocab="${k}" class="${ABA_OC === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  if (!ag || ABA_OC === 'erros') return `<div class="top"><div><h1>${ag ? 'Minhas ocorrências' : 'Erros técnicos'}</h1><div class="sub">Catálogo de erros técnicos avaliados nas ligações.</div></div></div>${ag ? abas : ''}${catalogoErros()}`;
  if (o.error) return `<div class="card">Não foi possível carregar: ${esc(o.error.message)}</div>`;
  OC = o.data || [];
  const mes = new Date().toLocaleDateString('sv').slice(0, 7), doMes = OC.filter((x) => x.data_auditoria.slice(0, 7) === mes);
  // multa entra no mês em que é descontada (mes_desconto, quando foi descontada em outro mês); parcelada: a parcela do mês
  const mesesEntre = (x, y) => (+y.slice(0, 4) - +x.slice(0, 4)) * 12 + (+y.slice(5, 7) - +x.slice(5, 7));
  const multas = OC.reduce((s, x) => { const n = Math.max(1, +x.parcelas || 1), k = mesesEntre(x.mes_desconto || x.data_auditoria, mes + '-01'); return s + (+x.desconto && k >= 0 && k < n ? +x.desconto / n : 0); }, 0);
  return `<div class="top"><div><h1>Minhas ocorrências</h1><div class="sub">Advertências, multas e outras providências registradas com você. Multas são descontadas do salário do mês.</div></div></div>${abas}
    <div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))"><div class="kpi ${doMes.length ? 'hl' : ''}"><div class="l">No mês</div><div class="v">${doMes.length}</div></div><div class="kpi"><div class="l">Multas no mês</div><div class="v">${multas ? '− ' + brl(multas) : 'R$ 0,00'}</div></div><div class="kpi"><div class="l">Total registrado</div><div class="v">${OC.length}</div></div></div>
    ${OC.length ? porMes(OC, (x) => x.data_auditoria).map(([m, l]) => `<div class="card mb"><h2>${nomeMes(m)}</h2><div class="list">${l.map((x) => `<button class="li" data-moc="${x.id}" style="width:100%;text-align:left;background:none;border:0;font:inherit;color:inherit;cursor:pointer"><span class="dot ${+x.desconto ? '' : 'g'}"></span><span class="tx"><b class="sm">${esc(titulo(x))}</b><span class="sm mut"> · ${fdy(x.data_auditoria)} · ${x.tipo === 'administrativa' ? 'administrativa' : 'ligação'}</span><div class="sm">${esc(x.providencia || '')}</div></span>${+x.desconto ? `<span class="tag co">multa ${brl(x.desconto)}</span>` : ''}</button>`).join('')}</div></div>`).join('')
      : '<div class="card"><div class="empty">Nenhuma ocorrência registrada com você. Continue assim!</div></div>'}`;
}
const titulo = (x) => x.tipo === 'administrativa' ? (x.motivo || 'Ocorrência administrativa') : (ER.find((e) => e.id === x.erro_id)?.curto || 'Erro na ligação');

export function acoesMeus(e, ctx, render) {
  if (e.type !== 'click' || !['meusfeedbacks', 'minhasocorrencias'].includes(ctx.rota)) return;
  const ab = e.target.closest('[data-mocab]'); if (ab) { ABA_OC = ab.dataset.mocab; return render?.(); }
  const f = e.target.closest('[data-mfb]'); if (f) { const x = FB.find((y) => y.id === f.dataset.mfb); if (x) mostrarFeedback(x); return; }
  const b = e.target.closest('[data-moc]'); if (!b) return;
  const x = OC.find((y) => y.id === b.dataset.moc); if (!x) return;
  modal(`<h2>${esc(titulo(x))}</h2><dl class="meta"><dt>Tipo</dt><dd>${x.tipo === 'administrativa' ? 'Administrativa' : 'Erro na ligação'}</dd><dt>Data</dt><dd>${fdy(x.data_auditoria)}${x.data_ligacao ? ` (ligação de ${fdy(x.data_ligacao)})` : ''}</dd>
    <dt>Providência</dt><dd>${esc(x.providencia || '—')}</dd>${+x.desconto ? `<dt>Multa</dt><dd>${brl(x.desconto)}${+x.parcelas > 1 ? ` em ${x.parcelas} parcelas` : ''}, descontada do salário de ${MES[+(x.mes_desconto || x.data_auditoria).slice(5, 7) - 1]}${+x.parcelas > 1 ? ' em diante' : ''}</dd>` : ''}</dl>
    ${x.descricao ? `<div class="quote" style="white-space:pre-line;margin-top:14px">${esc(x.descricao)}</div>` : ''}<div class="foot"><button class="btn" data-close>Fechar</button></div>`);
}
