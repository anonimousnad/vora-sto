/* Ficha equipes: um card por equipe com os agentes em quadros (avatar + atalho para a ficha) */
import { sb } from '../sb.js';
import { esc, ini, ic } from '../ui.js';
import { FA } from './agente.js';

export async function paginaEquipes(ctx) {
  const perfil = ctx.perfil.perfil;
  const [eq, ag, ld] = await Promise.all([
    sb.from('equipes').select('*').eq('ativo', true).order('ordem'),
    sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, rotulo, ativo, ordem, avatar_path').eq('ativo', true).order('ordem'),
    sb.from('liderancas').select('*'),
  ]);
  if (eq.error || ag.error) return `<div class="card">Não foi possível carregar as equipes: ${esc((eq.error || ag.error).message)}</div>`;
  const meuEq = perfil === 'lider' ? ld.data.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : perfil === 'closer' ? ctx.escopo : null;
  const quadro = (a, sub) => `<div class="fq"><span class="av fqa">${esc(ini(a.nome))}</span><b>${esc(a.nome)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}<button class="fqb" data-ficha="${a.id}" title="Abrir ficha de ${esc(a.nome)}" aria-label="Abrir ficha de ${esc(a.nome)}">${ic('rel', 17)}</button></div>`;
  const blocos = eq.data.filter((e) => !meuEq || e.id === meuEq).map((e) => {
    const l = ld.data.find((x) => x.equipe_id === e.id); const ags = ag.data.filter((a) => a.papel === 'agente' && a.equipe_id === e.id);
    return `<div class="card mb"><div class="row mb"><h2 style="margin:0">${esc(e.nome)}</h2><span class="sp"></span><span class="sm mut">${l ? 'Liderança ' + esc(l.nome) + ' · ' : ''}${ags.length} agente${ags.length !== 1 ? 's' : ''}</span></div>
    <div class="fqg">${ags.map((a) => quadro(a)).join('') || '<div class="empty">Nenhum agente.</div>'}</div></div>`;
  }).join('');
  return `<div class="top"><div><h1>Ficha equipes</h1></div></div>${blocos}`;
}

export function acoesEquipes(e, ctx) {
  if (ctx.rota !== 'equipes' || e.type !== 'click') return;
  const b = e.target.closest('[data-ficha]'); if (!b) return;
  FA.id = b.dataset.ficha; FA.mes = null; location.hash = 'agente';
}
