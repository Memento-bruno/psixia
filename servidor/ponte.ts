// Ponte do Google (pedido do Bruno, 26/10): o acesso do Google feito só pelo navegador dura 1
// hora. Para durar semanas, o Google exige trocar o código por um "acesso de renovação" usando a
// chave secreta do app, que não pode ir para o navegador. Este Worker faz só essa troca: recebe o
// código (ou a renovação) do próprio Psixia, junta a chave guardada como segredo no Cloudflare
// (GOOGLE_CLIENT_SECRET, nunca no código) e devolve a resposta do Google. Nenhum dado de paciente
// passa por aqui, e nada é guardado. Todo o resto continua sendo arquivo estático (site/).

type Env = {
  ASSETS: { fetch: (r: Request) => Promise<Response> };
  GOOGLE_CLIENT_SECRET?: string;
};

// Público (aparece no endereço de login); o mesmo de apps/web/src/nuvem/conta.ts.
const CLIENTE_GOOGLE = '488077956480-vskubo6djb9gi6ek5lcpsmoht99gv0oc.apps.googleusercontent.com';

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });

async function token(req: Request, env: Env, url: URL): Promise<Response> {
  // Só o próprio site pode pedir (outro site não usa a chave do Psixia). O site usa
  // "Referrer-Policy: no-referrer", e com ela o navegador manda "Origin: null" num POST do próprio
  // site; por isso vale também o Sec-Fetch-Site, que o navegador preenche e uma página não forja.
  const origem = req.headers.get('Origin');
  const doSite =
    origem === url.origin ||
    (req.headers.get('Sec-Fetch-Site') === 'same-origin' && (origem === null || origem === 'null'));
  if (!doSite) return json({ error: 'origem' }, 403);
  if (!env.GOOGLE_CLIENT_SECRET) return json({ error: 'sem_chave' }, 503);
  let p: {
    tipo?: string;
    codigo?: string;
    verificador?: string;
    volta?: string;
    renovacao?: string;
  };
  try {
    p = await req.json();
  } catch {
    return json({ error: 'pedido' }, 400);
  }
  const form = new URLSearchParams({
    client_id: CLIENTE_GOOGLE,
    client_secret: env.GOOGLE_CLIENT_SECRET,
  });
  if (p.tipo === 'codigo' && p.codigo && p.verificador && p.volta?.startsWith(`${url.origin}/`)) {
    form.set('grant_type', 'authorization_code');
    form.set('code', p.codigo);
    form.set('code_verifier', p.verificador);
    form.set('redirect_uri', p.volta);
  } else if (p.tipo === 'renovar' && p.renovacao) {
    form.set('grant_type', 'refresh_token');
    form.set('refresh_token', p.renovacao);
  } else return json({ error: 'pedido' }, 400);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const j = (await r.json()) as Record<string, unknown>;
  const { access_token, expires_in, refresh_token, scope, error, error_description } = j;
  // Só o resultado, para achar problemas nos logs do Worker (nunca os tokens).
  console.log(
    JSON.stringify({
      tipo: p.tipo,
      status: r.status,
      error,
      renovacao: Boolean(refresh_token),
      scope,
    }),
  );
  return json(
    { access_token, expires_in, refresh_token, scope, error, error_description },
    r.status,
  );
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/google/estado')
      return json({ pronto: Boolean(env.GOOGLE_CLIENT_SECRET) });
    if (url.pathname === '/api/google/token' && req.method === 'POST') return token(req, env, url);
    return env.ASSETS.fetch(req);
  },
};
