/* Avisos em pop-up: só o mais relevante para cada pessoa.
   Tarefa nova que alguém passou para você · ligação recebida · demonstrativo para confirmar ·
   vendas fechadas (head: da equipe; STO e diretoria: da empresa). Confere a cada minuto. */
import { sb } from './sb.js';
import { esc } from './ui.js';

const E = { desde: new Date().toISOString(), lig: null, pag: null, vendas: null, dia: null };

function caixa() {
  let c = document.getElementById('avisos');
  if (!c) { c = document.createElement('div'); c.id = 'avisos'; c.setAttribute('aria-live', 'polite'); document.body.appendChild(c); }
  return c;
}
export function aviso(titulo, texto, rota, tipo = '') {
  const c = caixa(), el = document.createElement('div');
  el.className = 'aviso ' + tipo;
  el.innerHTML = `<button class="ax" aria-label="Fechar">×</button><b>${esc(titulo)}</b>${texto ? `<span>${esc(texto)}</span>` : ''}`;
  el.addEventListener('click', (ev) => { if (!ev.target.closest('.ax') && rota) location.hash = rota; el.remove(); });
  c.prepend(el); while (c.children.length > 4) c.lastChild.remove();
  setTimeout(() => el.classList.add('sai'), 14e3); setTimeout(() => el.remove(), 14.6e3);
}
const brl = (v) => 'R$ ' + Math.round(+v || 0).toLocaleString('pt-BR');

export async function conferirAvisos(ctx, contarPagamentos) {
  const p = ctx.perfil; if (!p || document.hidden) return;
  const gestor = ['lider', 'admin', 'diretoria'].includes(p.perfil);
  let tq = null;
  if (p.perfil === 'agente' && p.agente_id) tq = sb.from('tarefas').select('titulo, prazo').eq('agente_id', p.agente_id);
  else if (p.perfil !== 'agente') tq = sb.from('tarefas').select('titulo, prazo').eq('para_perfil', p.id);
  const agora = new Date().toISOString();
  const [tar, lig, pag, ven] = await Promise.all([
    tq ? tq.gt('criado_em', E.desde).neq('criado_por', p.id).then((r) => r.data || [], () => []) : [],
    ['admin', 'lider', 'agente'].includes(p.perfil) && ctx.rota !== 'ligacoes' ? sb.rpc('ligacoes_novas').then((r) => Number(r.data) || 0, () => 0) : 0,
    contarPagamentos(ctx).catch(() => 0),
    gestor ? sb.rpc('vendas_hoje').then((r) => r.data, () => null) : null,
  ]);
  E.desde = agora;
  for (const t of tar.slice(0, 3)) aviso('Tarefa nova para você', t.titulo + (t.prazo ? ` · prazo ${t.prazo.slice(8, 10)}/${t.prazo.slice(5, 7)}` : ''), 'tarefas');
  if (tar.length > 3) aviso(`Mais ${tar.length - 3} tarefas novas`, '', 'tarefas');
  if (E.lig != null && lig > E.lig) aviso(lig - E.lig === 1 ? 'Ligação recebida' : `${lig - E.lig} ligações recebidas`, 'Abra em Ligações para ouvir.', 'ligacoes');
  E.lig = lig;
  if (E.pag != null && pag > E.pag) aviso('Demonstrativo para confirmar', 'O financeiro enviou o seu pagamento do mês.', p.perfil === 'agente' ? 'eu' : 'head');
  E.pag = pag;
  if (ven) {
    const dia = new Date().toLocaleDateString('sv');
    if (E.dia !== dia) { E.dia = dia; E.vendas = null; }
    if (E.vendas != null && ven.total > E.vendas) {
      const novas = ven.total - E.vendas, ult = ven.ultimas || [];
      if (novas === 1 && ult[0]) aviso('Venda fechada', `${ult[0].agente}${p.perfil !== 'lider' && ult[0].equipe ? ' · ' + ult[0].equipe : ''} · ${brl(ult[0].valor)}${ult[0].hora ? ' · ' + ult[0].hora : ''}`, 'resultados', 'venda');
      else aviso(`${novas} vendas fechadas`, `${ult.slice(0, Math.min(novas, 3)).map((x) => x.agente).join(', ')}${novas > 3 ? ' e outros' : ''} · hoje: ${ven.total} vendas, ${brl(ven.faturamento)}`, 'resultados', 'venda');
    }
    E.vendas = ven.total;
  }
}
