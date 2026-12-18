// VORA STO · aceita um link de primeiro acesso ou de redefinição de senha.
// O perfil vem do convite guardado no banco (pelo hash do token): quem abre o link não escolhe o perfil.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Mesma regra do front: login derivado do nome
export const loginDe = (nome: string) =>
  nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
const emailDe = (login: string) => `${login}@usuarios.vora-sto.app`;

// sem limite de tamanho: basta 1 número e 1 caractere especial (o login do Supabase ainda pode exigir um mínimo próprio)
const senhaOk = (p: string) => /\d/.test(p) && /[^A-Za-z0-9À-ú\s]/.test(p);

// senha que já apareceu em vazamentos (Have I Been Pwned): só o início do SHA-1 sai daqui; se o serviço falhar, não bloqueia
async function vazada(senha: string) {
  try {
    const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(senha)))).map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) return false;
    const fim = h.slice(5);
    return (await r.text()).split('\n').some((l) => { const [suf, n] = l.trim().split(':'); return suf === fim && Number(n) > 0; });
  } catch { return false; }
}

async function sha256(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);

  let body: { token?: string; nome?: string; senha?: string };
  try { body = await req.json(); } catch { return json({ erro: 'Requisição inválida.' }, 400); }
  const token = String(body.token || '').trim();
  const nome = String(body.nome || '').trim().replace(/\s+/g, ' ');
  const senha = String(body.senha || '');
  if (!/^[0-9a-f]{48}$/.test(token)) return json({ erro: 'Link inválido.' }, 400);
  if (!senhaOk(senha)) return json({ erro: 'A senha precisa ter pelo menos 1 número e 1 caractere especial.' }, 400);
  if (await vazada(senha)) return json({ erro: 'Essa senha já apareceu em vazamentos de dados na internet. Escolha outra.' }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const hash = await sha256(token);
  const { data: cv, error: e1 } = await db.from('convites').select('*').eq('token_hash', hash).maybeSingle();
  if (e1) return json({ erro: 'Não foi possível validar o link agora.' }, 500);
  if (!cv) return json({ erro: 'Link inválido.' }, 404);
  if (cv.usado_em) return json({ erro: 'Este link já foi usado. Peça um novo à administradora do STO.' }, 410);
  if (new Date(cv.expira_em) < new Date()) return json({ erro: 'Este link expirou. Peça um novo à administradora do STO.' }, 410);

  // Marca como usado antes de qualquer outra coisa (evita uso duplo simultâneo)
  const { data: marcado, error: e2 } = await db.from('convites')
    .update({ usado_em: new Date().toISOString() })
    .eq('id', cv.id).is('usado_em', null).select('id');
  if (e2 || !marcado?.length) return json({ erro: 'Este link já foi usado.' }, 410);
  const desfazer = () => db.from('convites').update({ usado_em: null }).eq('id', cv.id);

  // Redefinição de senha: conta já existe
  if (cv.tipo === 'redefinicao') {
    const { error } = await db.auth.admin.updateUserById(cv.usuario_id, { password: senha });
    if (error) { await desfazer(); return json({ erro: /password/i.test(error.message) ? 'Senha muito curta para o sistema de login. Use pelo menos 6 caracteres.' : 'Não foi possível redefinir a senha.' }, /password/i.test(error.message) ? 400 : 500); }
    await db.from('convites').update({ usado_por: cv.usuario_id }).eq('id', cv.id);
    const { data: pf } = await db.from('perfis').select('nome').eq('id', cv.usuario_id).single();
    return json({ ok: true, nome: pf?.nome });
  }

  // Primeiro acesso: cria a conta com o perfil do convite
  if (nome.length < 3) { await desfazer(); return json({ erro: 'Informe seu nome.' }, 400); }
  const login = loginDe(nome);
  const { data: existe } = await db.from('perfis').select('id').eq('login', login).maybeSingle();
  if (existe) { await desfazer(); return json({ erro: 'Já existe uma conta com esse nome. Use nome e sobrenome.' }, 409); }

  const { data: criado, error: e3 } = await db.auth.admin.createUser({
    email: emailDe(login), password: senha, email_confirm: true, user_metadata: { nome },
  });
  if (e3 || !criado?.user) {
    await desfazer();
    return json({ erro: /already/i.test(e3?.message || '') ? 'Já existe uma conta com esse nome. Use nome e sobrenome.' : /password/i.test(e3?.message || '') ? 'Senha muito curta para o sistema de login. Use pelo menos 6 caracteres.' : 'Não foi possível criar a conta.' }, 409);
  }

  const { error: e4 } = await db.from('perfis').insert({
    id: criado.user.id, nome, login, perfil: cv.perfil,
    lideranca_id: cv.lideranca_id, agente_id: cv.agente_id, reserva: cv.reserva,
  });
  if (e4) {
    await db.auth.admin.deleteUser(criado.user.id);
    await desfazer();
    return json({ erro: 'Não foi possível criar a conta.' }, 500);
  }
  await db.from('convites').update({ usado_por: criado.user.id }).eq('id', cv.id);
  return json({ ok: true, nome });
});
