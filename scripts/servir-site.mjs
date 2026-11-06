// Serve a pasta site/ localmente aplicando o arquivo _headers, como o Cloudflare Pages faria.
// Uso: node scripts/servir-site.mjs [porta]
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const RAIZ = 'site';
const porta = Number(process.argv[2] ?? 4180);
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.css': 'text/css',
};
// Interpreta o _headers do jeito do Cloudflare: blocos "caminho" + linhas indentadas "Nome: valor".
const regras = [];
for (const linha of readFileSync(join(RAIZ, '_headers'), 'utf8').split('\n')) {
  if (!linha.trim()) continue;
  if (!linha.startsWith(' ')) regras.push({ caminho: linha.trim(), cabecalhos: [] });
  else
    regras.at(-1)?.cabecalhos.push(
      linha
        .trim()
        .split(/:\s(.+)/)
        .slice(0, 2),
    );
}
const casa = (padrao, caminho) =>
  padrao.endsWith('*') ? caminho.startsWith(padrao.slice(0, -1)) : padrao === caminho;

createServer((req, res) => {
  const caminho = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
  if (caminho.includes('..')) return res.writeHead(400).end();
  // A ponte do Worker (servidor/ponte.ts) sem a chave do Google e sem recados: responde vazio,
  // como o Worker faz quando não há nada (sem erro no console do app).
  if (caminho.startsWith('/api/')) {
    res.setHeader('Content-Type', 'application/json');
    return res.end('{}');
  }
  let arquivo = join(RAIZ, caminho);
  if (existsSync(arquivo) && statSync(arquivo).isDirectory()) arquivo = join(arquivo, 'index.html');
  if (!existsSync(arquivo)) return res.writeHead(404).end('não encontrado');
  // Como o Cloudflare: todas as regras que casam somam os cabeçalhos (o mesmo nome em duas regras
  // sai com os dois valores juntos, separados por vírgula) e "! Nome" tira o que veio antes.
  for (const r of regras) {
    if (!casa(r.caminho, caminho)) continue;
    for (const [k, v] of r.cabecalhos) {
      if (k.startsWith('! ')) res.removeHeader(k.slice(2));
      else {
        const antes = res.getHeader(k);
        res.setHeader(k, antes ? `${antes}, ${v}` : v);
      }
    }
  }
  res.setHeader('Content-Type', TIPOS[extname(arquivo)] ?? 'application/octet-stream');
  createReadStream(arquivo).pipe(res);
}).listen(porta, () => console.log(`site/ em http://localhost:${porta}`));
