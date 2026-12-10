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
/* ---- central de notificações (sininho): guarda os avisos do dia, por usuário, neste navegador ---- */
let DONO = null;
export const setDonoNotif = (id) => { DONO = id; avisarSino(); };
const hojeL = () => new Date().toLocaleDateString('sv');
const chaveN = () => `sto.notif.${DONO}`;
export function lerNotif() {
  if (!DONO) return [];
  try { const d = JSON.parse(localStorage.getItem(chaveN()) || 'null'); return d && d.dia === hojeL() ? d.itens : []; } catch { return []; }
}
const gravarNotif = (itens) => { try { localStorage.setItem(chaveN(), JSON.stringify({ dia: hojeL(), itens: itens.slice(0, 60) })); } catch { /* sem espaço: ignora */ } avisarSino(); };
export const limparNotif = () => gravarNotif([]);
export const marcarLidas = () => gravarNotif(lerNotif().map((n) => ({ ...n, lida: true })));
export const naoLidas = () => lerNotif().filter((n) => !n.lida).length;
function avisarSino() { const n = naoLidas(); document.querySelectorAll('.sinobd').forEach((b) => { b.textContent = n > 9 ? '9+' : n; b.hidden = !n; }); }

export function aviso(titulo, texto, rota, tipo = '') {
  if (DONO) gravarNotif([{ t: titulo, x: texto || '', r: rota || '', h: new Date().toTimeString().slice(0, 5), tipo, lida: false }, ...lerNotif()]);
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
  if (p.perfil === 'suporte') {
    // sem nome real fora de Colaboradores: mostra o avatar, se houver
    const { data: ad } = await sb.from('funcionarios').select('avatar').eq('origem', 'formulario').gt('criado_em', E.desde).then((r) => r, () => ({ data: [] }));
    for (const f of (ad || []).slice(0, 3)) aviso('Formulário de admissão recebido', `${f.avatar ? f.avatar + ' enviou' : 'Chegou um formulário com'} os dados. Confira em Funcionários.`, 'funcionarios');
  }
  if (['suporte', 'lider', 'diretoria'].includes(p.perfil)) await voltaDeFerias(p);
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

/* volta de férias: um dia antes (no último dia de férias), uma vez por dia, para suporte, heads (só a equipe) e diretoria.
   Sem nome real fora de Colaboradores: usa o agente, a conta ou o avatar. */
async function voltaDeFerias(p) {
  const hoje = new Date().toLocaleDateString('sv'), k = `sto.voltaferias.${p.id}`;
  try { if (localStorage.getItem(k) === hoje) return; } catch { /* segue */ }
  const { data, error } = await sb.from('ferias').select('fim, funcionarios!inner(avatar, status, agentes(nome), perfis(nome, avatar))')
    .eq('tipo', 'gozo').eq('status', 'confirmada').eq('fim', hoje).then((r) => r, () => ({ data: null, error: true }));
  if (error) return;
  try { localStorage.setItem(k, hoje); } catch { /* ok */ }
  const nomes = (data || []).filter((x) => x.funcionarios?.status === 'ativo')
    .map((x) => x.funcionarios.agentes?.nome || x.funcionarios.perfis?.avatar || x.funcionarios.perfis?.nome || x.funcionarios.avatar).filter(Boolean);
  const sem = (data || []).length - nomes.length;
  if (!data?.length) return;
  const quem = nomes.length ? nomes.slice(0, 4).join(', ') + (nomes.length > 4 ? ` e mais ${nomes.length - 4}` : '') + (sem > 0 ? ` e mais ${sem}` : '') : `${data.length} ${data.length === 1 ? 'pessoa' : 'pessoas'}`;
  aviso(data.length === 1 ? 'Volta de férias amanhã' : `${data.length} voltam de férias amanhã`, `${quem} ${data.length === 1 ? 'volta' : 'voltam'} amanhã.`, 'funcionarios');
}

/* som de dinheiro (sintetizado no navegador, sem arquivo): moedas caindo + "plim" */
let _ac = null;
export function somDinheiro() {
  try {
    _ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const tocar = () => {
      const t0 = _ac.currentTime;
      [[1318, 0], [1568, 0.09], [2093, 0.18], [2637, 0.3]].forEach(([f, d], i) => {
        const o = _ac.createOscillator(), g = _ac.createGain();
        o.type = i === 3 ? 'sine' : 'triangle'; o.frequency.setValueAtTime(f, t0 + d);
        g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(i === 3 ? 0.22 : 0.15, t0 + d + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + (i === 3 ? 0.6 : 0.18));
        o.connect(g).connect(_ac.destination); o.start(t0 + d); o.stop(t0 + d + 0.65);
      });
    };
    if (_ac.state === 'suspended') {   // o navegador só libera som depois de um clique: toca no próximo clique
      const uma = () => { _ac.resume().then(tocar); document.removeEventListener('click', uma, true); };
      _ac.resume().then(() => (_ac.state === 'running' ? (document.removeEventListener('click', uma, true), tocar()) : null)).catch(() => {});
      document.addEventListener('click', uma, true);
    } else tocar();
  } catch { /* sem áudio */ }
}

/* Pote de ouro: 1x por dia, o saldo do cofre e quem está em 1º na semana (heads, agentes, diretoria e suporte) */
export async function avisoPote(ctx) {
  const p = ctx.perfil; if (!p || !['lider', 'agente', 'diretoria', 'suporte', 'admin'].includes(p.perfil)) return;
  const k = `sto.pote.${p.id}.${new Date().toLocaleDateString('sv')}`;
  try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch { return; }   // marca antes, para não repetir
  const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const { data: P } = await sb.rpc('pote_semana', { p_seg: d.toLocaleDateString('sv') });
  if (!P || !P.semana) { try { localStorage.removeItem(k); } catch { /* ok */ } return; }
  const lider = (P.equipes || [])[0], min = +P.parametros?.minimo || 50;
  const txt = lider && +lider.pontos > 0
    ? `1º lugar na semana: ${lider.nome} com ${lider.pontos} pontos${+lider.pontos < min ? ` (faltam ${min - lider.pontos} para o mínimo)` : ''}.`
    : 'Nenhuma equipe pontuou ainda nesta semana.';
  aviso(`Pote de ouro: ${brl(P.cofre)} no cofre`, txt, p.perfil === 'lider' ? 'pote' : p.perfil === 'agente' ? 'eu' : 'promocoes', 'venda potav');
  somDinheiro();
}
