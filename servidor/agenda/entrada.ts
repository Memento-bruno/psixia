// Entrada do Worker publicado (wrangler.agenda.jsonc): os arquivos de `publico/` vão dentro do
// próprio Worker, como texto, em vez de "static assets" do Cloudflare. O envio de static assets
// pela API precisa de um token próprio da sessão de envio, que o ambiente de publicação daqui não
// deixa passar. Custo: cada CSS/JS acorda o Worker (2 pedidos por visita, a ficha só ao tocar num
// horário), longe do limite gratuito (100 mil por dia); o navegador guarda por 5 minutos. Os testes
// usam `worker.ts` direto e leem `publico/` do disco.

import { paraOEnderecoNovo } from '../mudanca';
import agendaCss from './publico/_/agenda.css';
import agendaJs from './publico/_/agenda.js';
import embutirJs from './publico/_/embutir.js';
import fichaJs from './publico/_/ficha.js';
import interWoff2 from './publico/_/inter.woff2';
import loginFalhou from './publico/_/login-falhou.html';
import pacienteCss from './publico/_/paciente.css';
import pacienteJs from './publico/_/paciente.js';
import privacidade from './publico/_/privacidade.html';
import robots from './publico/robots.txt';
import worker, { type EnvAgenda } from './worker';

const CSP_TEXTO =
  "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

type Arquivo = { corpo: string | ArrayBuffer; tipo: string; extra?: Record<string, string> };
const html = (corpo: string): Arquivo => ({
  corpo,
  tipo: 'text/html; charset=utf-8',
  extra: {
    'Content-Security-Policy': CSP_TEXTO,
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  },
});

const ARQUIVOS: Record<string, Arquivo> = {
  '/_/agenda.css': { corpo: agendaCss, tipo: 'text/css; charset=utf-8' },
  '/_/agenda.js': { corpo: agendaJs, tipo: 'text/javascript; charset=utf-8' },
  // Para o site da psicóloga carregar de outra origem.
  '/_/embutir.js': {
    corpo: embutirJs,
    tipo: 'text/javascript; charset=utf-8',
    extra: { 'Cross-Origin-Resource-Policy': 'cross-origin' },
  },
  '/_/ficha.js': { corpo: fichaJs, tipo: 'text/javascript; charset=utf-8' },
  // Área do paciente (ADR 0029).
  '/_/paciente.js': { corpo: pacienteJs, tipo: 'text/javascript; charset=utf-8' },
  '/_/paciente.css': { corpo: pacienteCss, tipo: 'text/css; charset=utf-8' },
  '/_/privacidade.html': html(privacidade),
  '/_/login-falhou.html': html(loginFalhou),
  '/_/inter.woff2': { corpo: interWoff2, tipo: 'font/woff2' },
  '/robots.txt': { corpo: robots, tipo: 'text/plain; charset=utf-8' },
};

export { AgendaDO } from './worker';

export default {
  async fetch(req: Request, env: EnvAgenda & { ENDERECO_NOVO?: string }): Promise<Response> {
    // Depois da virada para o domínio (servidor/mudanca.ts): as páginas das agendas e do paciente
    // vão para o endereço novo; a API do app e as voltas do login (/_/) continuam aqui.
    const mudou = paraOEnderecoNovo(
      req,
      env.ENDERECO_NOVO,
      (c) => c.startsWith('/api/') || c.startsWith('/_/'),
    );
    if (mudou) return mudou;
    const a = ARQUIVOS[new URL(req.url).pathname];
    if (a && (req.method === 'GET' || req.method === 'HEAD'))
      return new Response(req.method === 'HEAD' ? null : a.corpo, {
        headers: {
          'Content-Type': a.tipo,
          'Cache-Control': 'public, max-age=300',
          'X-Content-Type-Options': 'nosniff',
          ...a.extra,
        },
      });
    return worker.fetch(req, env);
  },
};
