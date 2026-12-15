/* Questionário de conexão (perfil e expectativas)
   - Agente aprovado no treinamento: no login, antes de usar o sistema, preenche a ficha de admissão e o questionário.
   - Ficha em Funcionários: "Ver forms de conexão" mostra perguntas e respostas (STO, diretoria e suporte).
   As perguntas ficam no banco (conexao_perguntas); as respostas guardam o texto da pergunta como foi feita. */
import { sb } from '../sb.js';
import { $, esc, toast, modal } from '../ui.js';

/* o que falta para o agente recém-aprovado: { adm, cx } (true = pendente) */
export async function pendenciasDeEntrada(ctx) {
  const p = ctx.perfil;
  if (!p || p.perfil !== 'agente' || !p.candidato_id) return null;
  const [a, c] = await Promise.all([
    sb.rpc('admissao_pendente').then((x) => !!x.data, () => false),
    sb.rpc('conexao_pendente').then((x) => !!x.data, () => false),
  ]);
  return a || c ? { adm: a, cx: c } : null;
}

let PERG = [];
export async function telaBoasVindas(ctx, pend) {
  const nome = String(ctx.perfil.avatar || ctx.perfil.nome || '').trim().split(/\s+/)[0];
  const passo = (n, tit, sub, feito, botao) => `<div class="bvp ${feito ? 'ok' : ''}"><span class="bvn">${feito ? '✓' : n}</span><div style="flex:1"><b>${tit}</b><div class="sm mut">${sub}</div></div>${feito ? '<span class="tag ok">enviado</span>' : botao}</div>`;
  if (pend.cx && !pend.adm) return formularioConexao(ctx, true);
  return `<div class="bv"><div class="card"><h1 style="margin:0 0 4px">Parabéns, ${esc(nome)}! Você foi aprovado(a).</h1>
    <p class="mut" style="margin-top:0">Antes de começar, preencha os dois passos abaixo. O sistema libera assim que os dois forem enviados.</p>
    ${passo(1, 'Ficha de contratação', 'Seus dados pessoais para a admissão.', !pend.adm, '<button class="btn p" id="minhaadm">Preencher</button>')}
    ${passo(2, 'Questionário de conexão', 'Conte um pouco sobre você, sua rotina e suas expectativas.', !pend.cx, `<button class="btn ${pend.adm ? '' : 'p'}" id="bvcx">Responder</button>`)}
    <div class="foot" style="margin-top:14px"><button class="btn" id="sair">Sair</button></div></div></div>`;
}

async function formularioConexao(ctx, sozinho = false) {
  const { data, error } = await sb.from('conexao_perguntas').select('*').eq('ativo', true).order('ordem').order('id');
  if (error) return `<div class="card">Não foi possível carregar o questionário: ${esc(error.message)}</div>`;
  PERG = data || [];
  const campo = (q) => {
    const nm = `cx${q.id}`;
    if (q.tipo === 'escala') return `<div class="cxesc">${[...Array(11)].map((_, i) => `<label><input type="radio" name="${nm}" value="${i}"><span>${i}</span></label>`).join('')}</div>`;
    if (q.tipo === 'multipla') return `<div class="cxmul">${(q.opcoes || []).map((o) => `<label class="row" style="gap:8px"><input type="checkbox" name="${nm}" value="${esc(o)}" style="width:auto">${esc(o)}</label>`).join('')}
      <label class="row" style="gap:8px"><span class="sm mut">Outro:</span><input type="text" data-outro="${q.id}" maxlength="200" style="flex:1"></label></div>`;
    return `<textarea name="${nm}" rows="2" maxlength="2000"></textarea>`;
  };
  return `<div class="bv"><div class="card"><h1 style="margin:0 0 4px">Questionário de conexão</h1>
    <p class="mut" style="margin-top:0">Queremos conhecer você melhor para cuidar da sua adaptação. Não há resposta certa ou errada. Todas as perguntas são obrigatórias.</p>
    <form class="form" id="fcx">${PERG.map((q, i) => `<div class="f cxq"><span><b>${i + 1}.</b> ${esc(q.texto)}</span>${q.ajuda ? `<small class="mut" style="display:block">${esc(q.ajuda)}</small>` : ''}${campo(q)}</div>`).join('')}
    <div class="err" id="cxerr"></div><div class="foot">${sozinho ? '<button type="button" class="btn" id="sair">Sair</button>' : '<button type="button" class="btn" id="cxvolta">Voltar</button>'}<button class="btn p" id="cxenv">Enviar respostas</button></div></form></div></div>`;
}

export function ligarBoasVindas(ctx, render) {
  $('#bvcx')?.addEventListener('click', async () => { $('#app').innerHTML = await formularioConexao(ctx); ligarBoasVindas(ctx, render); });
  $('#cxvolta')?.addEventListener('click', () => render());
  $('#fcx')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const resp = PERG.map((q) => {
      const nm = `cx${q.id}`;
      if (q.tipo === 'escala') return { id: q.id, r: document.querySelector(`[name="${nm}"]:checked`)?.value || '' };
      if (q.tipo === 'multipla') {
        const v = [...document.querySelectorAll(`[name="${nm}"]:checked`)].map((x) => x.value), o = document.querySelector(`[data-outro="${q.id}"]`)?.value.trim();
        return { id: q.id, r: [...v, ...(o ? [o] : [])].join(';') };
      }
      return { id: q.id, r: document.querySelector(`[name="${nm}"]`)?.value.trim() || '' };
    });
    const falta = resp.findIndex((x) => !x.r);
    if (falta >= 0) { $('#cxerr').textContent = `Falta responder a pergunta ${falta + 1}.`; document.querySelectorAll('.cxq')[falta]?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const bt = $('#cxenv'); bt.disabled = true; bt.textContent = 'Enviando…';
    const { error } = await sb.rpc('enviar_conexao', { p_respostas: resp });
    if (error) { bt.disabled = false; bt.textContent = 'Enviar respostas'; return ($('#cxerr').textContent = error.message); }
    toast('Obrigado! Respostas enviadas.'); render();
  });
}

/* ficha em Funcionários: perguntas e respostas no padrão do sistema */
export async function verConexao(f) {
  const { data, error } = await sb.from('conexao_respostas').select('*').eq('funcionario_id', f.id).order('respondido_em', { ascending: false });
  if (error) return toast(error.message);
  if (!data?.length) return toast('Esta pessoa ainda não tem questionário de conexão.');
  const quando = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  const resp = (r) => (String(r || '').includes(';') && !/\n/.test(r) ? `<div class="chips">${String(r).split(';').filter(Boolean).map((x) => `<span class="chip">${esc(x.trim())}</span>`).join('')}</div>` : `<p style="margin:2px 0 0;white-space:pre-wrap">${r ? esc(r) : '<span class="mut">—</span>'}</p>`);
  modal(`<h2 style="margin:0">Forms de conexão · ${esc(f.avatar || f.nome)}</h2>
    ${data.map((x) => `<div class="sm mut" style="margin:4px 0 10px">Respondido em ${quando(x.respondido_em)}${x.origem === 'forms' ? ' · importado do Google Forms' : ''}</div>
      <div class="cxver">${(x.respostas || []).map((q, i) => `<div class="cxi"><div class="sm"><b>${i + 1}.</b> ${esc(q.p)}</div>${resp(q.r)}</div>`).join('')}</div>`).join('<hr>')}
    <div class="foot"><button class="btn p" data-close>Fechar</button></div>`, true);
}
