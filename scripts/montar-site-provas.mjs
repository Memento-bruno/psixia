// Junta as páginas das provas num site só (pasta site/), pronto para o Worker do Cloudflare.
// Uso: pnpm build:provas
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import conexoes from "../apps/web/conexoes.json" with { type: "json" };

const PROVAS = [
  {
    pasta: "prova-1",
    origem: "spikes/sqlite-opfs/dist",
    titulo: "Prova 1: banco cifrado no navegador",
  },
  {
    pasta: "prova-2",
    origem: "spikes/nuvem-drive/dist",
    titulo: "Prova 2: Google Drive e OneDrive",
  },
  {
    pasta: "prova-3",
    origem: "spikes/typst-pdf/dist",
    titulo: "Prova 3: recibo e declaração em PDF",
  },
  {
    pasta: "prova-4",
    origem: "spikes/passkey-prf/dist",
    titulo: "Prova 4: destravar com digital ou rosto",
  },
  {
    pasta: "verificador",
    origem: "apps/verificador/dist",
    titulo: "Verificador do banco da versão antiga (Fase 1)",
  },
  {
    pasta: "sobre",
    origem: "apps/sobre",
    titulo: "Site do Psixia, política de privacidade e termos de uso (Fase 6)",
  },
  {
    pasta: "app",
    origem: "apps/web/dist",
    titulo: "Psixia: o app em construção (Fase 2, dados inventados)",
  },
];

rmSync("site", { recursive: true, force: true });
mkdirSync("site");
for (const p of PROVAS)
  cpSync(p.origem, `site/${p.pasta}`, { recursive: true });
// A página inicial do Psixia (apps/site) fica na raiz do site; a lista das provas passa para /provas/.
cpSync("apps/site", "site", { recursive: true });
// As imagens da página inicial vão DENTRO do HTML (data:), para não dependerem de outro pedido:
// redes de empresa que bloqueiam os arquivos de imagem, mas deixam a página abrir, continuam mostrando tudo.
// Cada imagem entra uma vez só (22/12): a página "Cinema" mostra algumas telas em dois lugares, e
// repetir os dados dentro do HTML deixava a página 350 kB mais pesada. A repetição segue como
// arquivo, e o cinema.js usa a cópia de dentro (data-tela) se o arquivo não chegar.
{
  const html = readFileSync("site/index.html", "utf8");
  const vistas = new Set();
  const dentro = html.replace(
    /(?<!id="historia-imagem" )(src|poster)="\.\/telas\/([\w-]+)\.webp"/g,
    (igual, atributo, nome) => {
      if (vistas.has(nome)) return igual;
      vistas.add(nome);
      const dados = readFileSync(`site/telas/${nome}.webp`).toString("base64");
      return `${atributo}="data:image/webp;base64,${dados}" data-tela="${nome}"`;
    },
  );
  writeFileSync("site/index.html", dentro);
}
mkdirSync("site/provas");

const itens = PROVAS.map(
  (p) => `      <li><a href="../${p.pasta}/">${p.titulo}</a></li>`,
).join("\n");
writeFileSync(
  "site/provas/index.html",
  `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>Psixia · Provas técnicas</title>
    <style>
      :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
      body { margin: 0 auto; max-width: 40rem; padding: 1rem; line-height: 1.6; }
      li { margin: 0.75rem 0; font-size: 1.1rem; }
    </style>
  </head>
  <body>
    <h1>Psixia · Provas técnicas</h1>
    <p>Páginas descartáveis da Fase 0. Usam só dados inventados e nada sai do aparelho.</p>
    <ul>
${itens}
    </ul>
  </body>
</html>
`,
);

// Cabeçalhos do Cloudflare (o Worker de arquivos estáticos lê o _headers). COOP/COEP deixam o navegador isolado (SharedArrayBuffer),
// o que o banco no navegador pode precisar; nosniff e a CSP fecham portas comuns de ataque.
// A prova 3 precisa de 'unsafe-eval': o código gerado do compilador Typst cria funções a partir
// de texto (new Function). Por isso a CSP vai por pasta, e só a prova 3 recebe a versão relaxada.
// A prova 2 conversa com o Google e a Microsoft. O OneDrive entrega os arquivos por endereços de
// download que mudam de domínio, por isso só ela libera conexões HTTPS em geral. O app (/app/) libera
// só os endereços de apps/web/conexoes.json, a mesma lista da CSP do index.html do app: o navegador
// aplica as duas juntas, e um endereço que falte numa delas fica bloqueado (foi o que aconteceu com
// a API da Meta do WhatsApp automático até 01/11).
const csp = (extra, conexoes = "", frames = "") =>
  `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'${extra}; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'${conexoes}; object-src 'none'; base-uri 'none'${frames ? `; frame-src${frames}` : ""}; frame-ancestors 'none'`;
// A CSP padrão vale para TODO caminho (/*, 06/11): antes ia só em "/" exato, e /manifesto e
// qualquer página nova saíam sem CSP e sem frame-ancestors. As pastas que precisam de outra tiram a
// padrão com "! Content-Security-Policy" (senão o Cloudflare manda as duas, e o navegador aplica
// as duas juntas) e põem a delas.
const trocar = (caminho, politica) => `${caminho}
  ! Content-Security-Policy
  Content-Security-Policy: ${politica}
`;
// Publicação (18/11): a página inicial, o manifesto e /sobre/ (privacidade e termos) aparecem nas
// buscas; o resto (app, login, provas) continua com "noindex". O Google pede a página inicial e a
// política de privacidade públicas para o login sair do modo de teste.
const liberarBusca = [
  "/",
  "/index.html",
  "/manifesto",
  "/manifesto.html",
  "/suporte",
  "/suporte.html",
  "/sobre/*",
];
writeFileSync(
  "site/_headers",
  `/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Robots-Tag: noindex
  Content-Security-Policy: ${csp("")}

${liberarBusca.map((c) => `${c}\n  ! X-Robots-Tag\n`).join("\n")}
${trocar("/prova-2/*", csp("", " https:"))}
${trocar("/prova-3/*", csp(" 'unsafe-eval'"))}
${trocar(
  "/app/*",
  csp(
    "",
    ` ${conexoes.nuvem.join(" ")}`,
    // A prévia da agenda incorporada é um quadro da própria agenda.
    ` ${conexoes.nuvem.filter((c) => c.includes("agenda")).join(" ")}`,
  ),
)}
${trocar(
  "/app/assets/transcricao/*",
  // O worker do Whisper (ADR 0025): só o próprio site (o motor ONNX) e o Hugging Face (os pesos do
  // modelo); nada da nuvem, da Meta ou do e-mail (06/11). O motor monta funções a partir de texto
  // (embind, new Function no .mjs do onnxruntime-web), o que 'wasm-unsafe-eval' não cobre: por isso
  // só esta pasta recebe 'unsafe-eval'. O worker só recebe áudio e devolve texto (não vê o banco).
  csp(" 'unsafe-eval'", ` ${conexoes.transcricao.join(" ")}`),
)}`,
);
console.log(`site/ montado com ${PROVAS.length} provas`);
