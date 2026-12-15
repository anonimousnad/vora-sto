// VORA STO · cria o acesso do candidato ao treinamento, sem link:
// login = primeiro e segundo nome do candidato; senha gerada na hora, diferente para cada candidato.
// Clicar de novo gera uma nova senha (enquanto ele ainda usa a senha gerada).
// Só o suporte ou o STO chamam (conferido no banco com o token de quem está logado).
// Quando o candidato é contratado, o sistema pede que ele crie a própria senha no primeiro login como agente.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// mesma regra do front (src/sb.js) e da função aceitar-convite
const loginDe = (nome: string) =>
  nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
const emailDe = (login: string) => `${login}@usuarios.vora-sto.app`;
const PART = /^(da|de|do|das|dos|e)$/i;

// senha legível: 6 letras/números sem caracteres que confundem + 2 números + 1 especial
const novaSenha = () => {
  const r = (alf: string, n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => alf[x % alf.length]).join('');
  return r('ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789', 6) + r('23456789', 2) + r('@#$%&!', 1);
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);

  let body: { candidato?: string };
  try { body = await req.json(); } catch { return json({ erro: 'Requisição inválida.' }, 400); }
  const cid = String(body.candidato || '');
  if (!/^[0-9a-f-]{36}$/.test(cid)) return json({ erro: 'Candidato inválido.' }, 400);

  // quem chama precisa ser suporte ou STO
  const url = Deno.env.get('SUPABASE_URL')!;
  const quem = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } }, auth: { persistSession: false },
  });
  const { data: pode } = await quem.rpc('rs_gerencia');
  if (pode !== true) return json({ erro: 'Só o suporte ou o STO geram o acesso do treinamento.' }, 403);

  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: c } = await db.from('candidatos').select('id, nome, situacao').eq('id', cid).maybeSingle();
  if (!c) return json({ erro: 'Candidato não encontrado.' }, 404);
  if (c.situacao !== 'ativo') return json({ erro: 'Este candidato não está mais no processo.' }, 409);
  const { data: ja } = await db.from('perfis').select('id, login, trocar_senha').eq('candidato_id', cid).maybeSingle();
  if (ja) {
    // criou a própria senha pelo link antigo: não mexe
    if (!ja.trocar_senha) return json({ ok: true, login: ja.login, senha: null, existente: true });
    // ainda usa a senha gerada: gera outra (a anterior deixa de valer)
    const senha = novaSenha();
    const { error } = await db.auth.admin.updateUserById(ja.id, { password: senha });
    if (error) return json({ erro: 'Não foi possível gerar a nova senha.' }, 500);
    return json({ ok: true, login: ja.login, senha, existente: true });
  }

  // login: primeiro e segundo nome; se já existir, tenta com o terceiro e depois com número
  const partes = String(c.nome).trim().split(/\s+/).filter((w: string, i: number) => i === 0 || !PART.test(w));
  const tentativas = [partes.slice(0, 2).join(' '), partes.slice(0, 3).join(' '), partes.join(' ')]
    .filter((x, i, a) => x && a.indexOf(x) === i);
  for (let n = 2; n <= 9; n++) tentativas.push(partes.slice(0, 2).join(' ') + ' ' + n);
  let login = '', nomeLogin = '';
  for (const t of tentativas) {
    const l = loginDe(t);
    const { data: existe } = await db.from('perfis').select('id').eq('login', l).maybeSingle();
    if (!existe) { login = l; nomeLogin = t; break; }
  }
  if (!login) return json({ erro: 'Não foi possível montar um login livre para esse nome.' }, 409);

  const senha = novaSenha();
  const { data: criado, error: e1 } = await db.auth.admin.createUser({
    email: emailDe(login), password: senha, email_confirm: true, user_metadata: { nome: c.nome },
  });
  if (e1 || !criado?.user) return json({ erro: /already/i.test(e1?.message || '') ? 'Já existe uma conta com esse login.' : 'Não foi possível criar o acesso.' }, 409);

  const { error: e2 } = await db.from('perfis').insert({
    id: criado.user.id, nome: c.nome, login, perfil: 'candidato', candidato_id: cid, trocar_senha: true,
  });
  if (e2) { await db.auth.admin.deleteUser(criado.user.id); return json({ erro: 'Não foi possível criar o acesso.' }, 500); }

  const { data: eu } = await quem.auth.getUser();
  await db.from('candidato_eventos').insert({
    candidato_id: cid, tipo: 'comentario', texto: `Acesso ao treinamento criado (login: ${nomeLogin})`, autor: eu?.user?.id || null,
    autor_nome: eu?.user?.id ? (await db.from('perfis').select('nome').eq('id', eu.user.id).maybeSingle()).data?.nome : null,
  });
  return json({ ok: true, login, nome_login: nomeLogin, senha });
});
