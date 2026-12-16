// VORA STO · Botão de emergência da diretoria (suspeita de vazamento de dados).
// Confere: quem chama é diretoria ativa + frase "APAGAR TUDO" + senha da própria conta + chave de segurança.
// Depois: apaga as contas de login de todos (menos quem disparou), desliga a planilha, apaga todos os dados
// e todos os arquivos. Quem disparou fica como administradora, num sistema vazio, para recomeçar.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const FRASE = 'APAGAR TUDO';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);
  let body: { frase?: string; chave?: string; senha?: string };
  try { body = await req.json(); } catch { return json({ erro: 'Requisição inválida.' }, 400); }

  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const quem = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } }, auth: { persistSession: false } });
  const { data: u } = await quem.auth.getUser();
  if (!u?.user) return json({ erro: 'Entre de novo no sistema.' }, 401);
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: eu } = await db.from('perfis').select('id, login, perfil, ativo').eq('id', u.user.id).maybeSingle();
  if (!eu || eu.perfil !== 'diretoria' || !eu.ativo) return json({ erro: 'Só a diretoria usa o botão de emergência.' }, 403);

  if (String(body.frase || '').trim().toUpperCase() !== FRASE) return json({ erro: `Digite ${FRASE} para confirmar.` }, 400);
  // senha da própria conta, conferida de novo agora
  const teste = createClient(url, anon, { auth: { persistSession: false } });
  const { error: eSenha } = await teste.auth.signInWithPassword({ email: u.user.email!, password: String(body.senha || '') });
  if (eSenha) return json({ erro: 'Senha incorreta.' }, 403);
  const { data: ok } = await db.rpc('emergencia_conferir_chave', { p_chave: String(body.chave || '') });
  if (ok !== true) return json({ erro: 'Chave de segurança incorreta.' }, 403);

  const erros: string[] = [];
  // 1) contas de login: todas, menos a de quem disparou (corta o acesso primeiro)
  let apagadas = 0;
  for (let volta = 0; volta < 50; volta++) {
    const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) { erros.push('contas: ' + error.message); break; }
    const outros = (data?.users || []).filter((x) => x.id !== eu.id);
    if (!outros.length) break;
    let nessa = 0;
    for (const x of outros) { const { error: e } = await db.auth.admin.deleteUser(x.id); if (e) erros.push('conta: ' + e.message); else { apagadas++; nessa++; } }
    if (!nessa) break;   // nada mais sai: evita laço infinito
  }
  // 2) dados (inclui o vínculo da planilha) — quem disparou fica como administradora
  const { data: tabelas, error: eDados } = await db.rpc('emergencia_apagar_dados', { p_manter: eu.id });
  if (eDados) erros.push('dados: ' + eDados.message);
  // 3) arquivos de todos os buckets
  let arquivos = 0;
  const { data: buckets } = await db.storage.listBuckets();
  for (const b of buckets || []) {
    const pastas = [''], vistas = new Set(['']);
    while (pastas.length) {
      const pasta = pastas.pop()!;
      for (let volta = 0; volta < 500; volta++) {   // sempre do começo: o que foi apagado sai da lista
        const { data: itens, error } = await db.storage.from(b.id).list(pasta, { limit: 1000, offset: 0 });
        if (error) { erros.push(`arquivos ${b.id}: ${error.message}`); break; }
        for (const i of itens || []) { const c = (pasta ? pasta + '/' : '') + i.name; if (!i.id && !vistas.has(c)) { vistas.add(c); pastas.push(c); } }
        const arqs = (itens || []).filter((i) => i.id).map((i) => (pasta ? pasta + '/' : '') + i.name);
        if (!arqs.length) break;
        const { error: e } = await db.storage.from(b.id).remove(arqs);
        if (e) { erros.push(`arquivos ${b.id}: ${e.message}`); break; }
        arquivos += arqs.length;
      }
    }
  }
  return json({ ok: erros.length === 0, contas: apagadas, tabelas, arquivos, erros });
});
