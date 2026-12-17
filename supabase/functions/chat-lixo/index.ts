// VORA STO · Chat: apaga os arquivos que saíram do chat (fila chat_lixo, só os já vencidos e sem uso).
// Não recebe nenhum dado: quem chama só pede para rodar a limpeza do que já está vencido.
import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async () => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: paths, error } = await db.rpc('chat_lixo_vencido', { p_lim: 500 });
  if (error) return new Response(JSON.stringify({ erro: error.message }), { status: 500 });
  const lista = (paths || []) as string[];
  let apagados = 0;
  for (let i = 0; i < lista.length; i += 100) {
    const parte = lista.slice(i, i + 100);
    const { error: e } = await db.storage.from('chat').remove(parte);
    if (!e) { await db.from('chat_lixo').delete().in('path', parte); apagados += parte.length; }
  }
  return new Response(JSON.stringify({ apagados }), { headers: { 'Content-Type': 'application/json' } });
});
