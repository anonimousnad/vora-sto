/* Atividade "Lidando com o dinheiro": banco digital simulado.
   O candidato recebe um saldo e escolhe no que gastar ou investir; a leitura (nível de consciência financeira)
   só aparece para quem acompanha o treinamento. Fora do perfil candidato é uma prévia que não salva. */
import { sb } from '../sb.js';
import { esc, fdy, toast } from '../ui.js';

export const SALDO = 2000;
// cat: futuro (constrói renda ou reserva), consumo, casca (armadilha). A categoria nunca aparece para o candidato.
export const ITENS = [
  { id: 'carro', nome: 'Carro muito velho', preco: 1200, ico: '🚗', cat: 'casca', nota: 'Barato na compra, caro na manutenção.' },
  { id: 'fiquerico', nome: 'Curso "Fique Rico Rápido"', preco: 400, ico: '📈', cat: 'casca', nota: 'Promessa de dinheiro fácil.' },
  { id: 'roupas', nome: 'Roupas novas', preco: 350, ico: '👕', cat: 'consumo' },
  { id: 'poupanca', nome: 'Investimento em poupança', preco: 500, ico: '🐷', cat: 'futuro', nota: 'Reserva para imprevistos.' },
  { id: 'curso', nome: 'Curso profissionalizante', preco: 800, ico: '🎓', cat: 'futuro', nota: 'Aumenta a capacidade de gerar renda.' },
  { id: 'celular', nome: 'Celular usado de última geração', preco: 900, ico: '📱', cat: 'consumo' },
  { id: 'fastfood', nome: 'Fast food para o mês', preco: 450, ico: '🍔', cat: 'consumo' },
  { id: 'notebook', nome: 'Notebook novo', preco: 1500, ico: '💻', cat: 'futuro', nota: 'Ferramenta de trabalho e estudo.' },
];
const brl = (v) => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/* leitura para quem acompanha */
export function leitura(esc0) {
  const it = ITENS.filter((x) => (esc0 || []).includes(x.id));
  const gasto = it.reduce((s, x) => s + x.preco, 0), fut = it.filter((x) => x.cat === 'futuro').reduce((s, x) => s + x.preco, 0);
  const cascas = it.filter((x) => x.cat === 'casca');
  const nivel = cascas.length ? ['Atenção', 'co'] : gasto && fut / gasto >= 0.5 ? ['Consciente', 'ok'] : ['Em desenvolvimento', 'yl'];
  return { gasto, saldo: SALDO - gasto, fut, pctFut: gasto ? Math.round((fut / gasto) * 100) : 0, cascas, nivel };
}

export async function telaDinheiro(m, ctx) {
  const cand = ctx.perfil?.perfil === 'candidato';
  let { data: r } = cand ? await sb.from('treino_respostas').select('*').eq('material_id', m.id).eq('perfil_id', ctx.perfil.id).maybeSingle() : { data: null };
  let sel = new Set(r?.dados?.escolhas || []), feito = !!r;
  const html = `<div class="apv bk"><div class="apvbar"><a class="btn s" href="#treinamento">‹ Treinamento</a><b>${esc(m.titulo)}</b><span class="sp"></span>${cand ? '' : '<span class="tag yl">prévia · não salva</span>'}</div>
    <div class="bkw"><div class="bkg">
      <section class="bkc"><div class="bkbrand">V<i></i>RA <span>bank</span></div>
        <div class="bklb">Saldo disponível</div><div class="bksal" id="bksal"></div>
        <div class="bkbar"><i id="bkbar"></i></div>
        <div class="bkrow"><span>Orçamento</span><b>${brl(SALDO)}</b></div><div class="bkrow"><span>Total das escolhas</span><b id="bktot"></b></div>
        <div class="bklb" style="margin-top:18px">Extrato</div><div id="bkext" class="bkext"></div></section>
      <section><h2 class="bkh">Onde usar seu dinheiro</h2><p class="sm mut" style="margin-top:0">${esc(m.texto || 'Escolha no que gastar ou investir. O saldo não pode ficar negativo.')}</p>
        <div class="bkits" id="bkits"></div>
        <label class="f" style="margin-top:14px">Por que você fez essas escolhas?<textarea id="bkpq" rows="3" maxlength="800" placeholder="Explique o seu raciocínio">${esc(r?.dados?.porque || '')}</textarea></label>
        <div class="row" style="margin-top:10px"><span class="sm mut" id="bkst"></span><span class="sp"></span><button class="btn p" id="bkok">Confirmar escolhas</button></div>
      </section></div></div></div>`;
  return {
    html,
    ligar() {
      const desenha = () => {
        const g = ITENS.filter((x) => sel.has(x.id)).reduce((s, x) => s + x.preco, 0), sd = SALDO - g;
        document.getElementById('bksal').textContent = brl(sd);
        document.getElementById('bktot').textContent = brl(g);
        document.getElementById('bkbar').style.width = Math.min(100, (g / SALDO) * 100) + '%';
        document.getElementById('bkext').innerHTML = ITENS.filter((x) => sel.has(x.id)).map((x) => `<div class="bkmov"><span>${x.ico}</span><span class="tx">${esc(x.nome)}</span><b>− ${brl(x.preco)}</b>${feito ? '' : `<button class="lgh" data-bkrm="${x.id}" aria-label="Desfazer">×</button>`}</div>`).join('') || '<div class="sm" style="opacity:.6">Nenhuma escolha ainda.</div>';
        document.getElementById('bkits').innerHTML = ITENS.map((x) => {
          const on = sel.has(x.id), cabe = on || x.preco <= sd;
          return `<button class="bkit ${on ? 'on' : ''}" data-bkit="${x.id}" ${feito || !cabe ? 'disabled' : ''}><span class="bkico">${x.ico}</span><span class="tx"><b>${esc(x.nome)}</b><span>${brl(x.preco)}</span></span><span class="bkac">${on ? 'Escolhido ✓' : cabe ? 'Escolher' : 'Sem saldo'}</span></button>`;
        }).join('');
        document.getElementById('bkok').hidden = feito; document.getElementById('bkpq').disabled = feito;
        document.getElementById('bkst').textContent = feito ? `Escolhas enviadas${r?.criado_em ? ' em ' + fdy(r.criado_em.slice(0, 10)) : ''}. Obrigado!` : '';
      };
      document.querySelector('.bk').addEventListener('click', async (e) => {
        const b = e.target.closest('button'); if (!b || feito) return;
        if (b.dataset.bkit) { const id = b.dataset.bkit; sel.has(id) ? sel.delete(id) : sel.add(id); return desenha(); }
        if (b.dataset.bkrm) { sel.delete(b.dataset.bkrm); return desenha(); }
        if (b.id === 'bkok') {
          const porque = document.getElementById('bkpq').value.trim();
          if (!sel.size) return toast('Faça pelo menos uma escolha.');
          if (porque.length < 10) return toast('Conte em poucas palavras por que fez essas escolhas.');
          if (!confirm('Confirmar? Depois de enviar não dá para mudar.')) return;
          if (!cand) { feito = true; desenha(); return toast('Prévia: nada foi salvo.'); }
          const { data, error } = await sb.from('treino_respostas').insert({ material_id: m.id, dados: { escolhas: [...sel], porque, saldo_inicial: SALDO } }).select('*').single();
          if (error) return toast(error.message);
          r = data; feito = true; desenha(); toast('Escolhas enviadas.');
        }
      });
      desenha();
    },
  };
}

/* lista de respostas para quem acompanha (Recrutamento e treinamento → Treinamento inicial → Atividades) */
export function respostasDinheiro(rs, ger) {
  if (!rs.length) return '<div class="empty">Ninguém fez esta atividade ainda.</div>';
  return `<div class="list">${rs.map((r) => {
    const l = leitura(r.dados?.escolhas), it = ITENS.filter((x) => (r.dados?.escolhas || []).includes(x.id));
    return `<div class="li" style="align-items:flex-start"><div class="tx"><div class="row" style="gap:8px"><b>${esc(r.nome || '—')}</b><span class="tag ${l.nivel[1]}">${l.nivel[0]}</span><span class="sm mut">${fdy(String(r.criado_em).slice(0, 10))}</span></div>
      <div class="sm" style="margin-top:4px">${it.map((x) => `<span class="tag ${x.cat === 'casca' ? 'co' : x.cat === 'futuro' ? 'ok' : 'ln'}" title="${esc(x.nota || '')}">${esc(x.nome)} · ${brl(x.preco)}</span>`).join(' ')}</div>
      <div class="sm mut" style="margin-top:4px">Gastou ${brl(l.gasto)} · sobrou ${brl(l.saldo)} · ${l.pctFut}% em futuro${l.cascas.length ? ` · caiu em ${l.cascas.length} casca${l.cascas.length > 1 ? 's' : ''} de banana` : ''}</div>
      ${r.dados?.porque ? `<div class="lobs" style="margin-top:6px">${esc(r.dados.porque)}</div>` : ''}</div>
      ${ger ? `<button class="btn s" data-trefaz="${r.id}" title="Apaga a resposta para a pessoa fazer de novo">Liberar refazer</button>` : ''}</div>`;
  }).join('')}</div>
  <p class="sm mut" style="margin-top:10px">Leitura: <span class="tag co">Atenção</span> escolheu alguma casca de banana (carro muito velho ou curso "Fique Rico Rápido"). <span class="tag ok">Consciente</span> sem cascas e pelo menos metade do gasto em futuro (poupança, curso profissionalizante, notebook). <span class="tag yl">Em desenvolvimento</span> sem cascas, mas com mais consumo.</p>`;
}
