import type { Pedido } from './worker';

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let proximoId = 0;
const pendentes = new Map<number, { ok: (v: unknown) => void; erro: (e: Error) => void }>();

worker.onmessage = (
  ev: MessageEvent<{ id: number; ok: boolean; resultado?: unknown; erro?: string }>,
) => {
  const p = pendentes.get(ev.data.id);
  pendentes.delete(ev.data.id);
  if (ev.data.ok) p?.ok(ev.data.resultado);
  else p?.erro(new Error(ev.data.erro));
};

function pedir<T = Record<string, unknown>>(pedido: Pedido): Promise<T> {
  const id = proximoId++;
  return new Promise((ok, erro) => {
    pendentes.set(id, { ok: ok as (v: unknown) => void, erro });
    worker.postMessage({ id, pedido });
  });
}

// Só na prova: a chave fica no localStorage para a etapa 2 funcionar depois de fechar a aba.
// No app de verdade a chave dos dados nunca fica guardada aberta (ver §4.3 do plano).
const CHAVE_LS = 'psieasy-prova1-chave';

function novaChaveHex(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

function elemento<T extends HTMLElement>(seletor: string): T {
  const el = document.querySelector<T>(seletor);
  if (!el) throw new Error(`Elemento ${seletor} não encontrado`);
  return el;
}
const log = elemento<HTMLDivElement>('#log');
const resumo = elemento<HTMLDivElement>('#resumo');
const escrever = (texto: string) => {
  log.textContent += `${texto}\n`;
};
const avisar = (texto: string) => {
  const p = document.createElement('p');
  p.className = 'aviso';
  p.textContent = `ℹ ${texto}`;
  resumo.append(p);
};
const marcar = (ok: boolean, texto: string) => {
  const p = document.createElement('p');
  p.className = ok ? 'ok' : 'falha';
  p.textContent = `${ok ? '✔' : '✘'} ${texto}`;
  resumo.append(p);
  return ok;
};

export interface ResultadoEtapa1 {
  info: Record<string, unknown>;
  criar: { msAbrir: number; msGravar: number; total: number };
  abrir: { msAbrir: number; msLista: number; total: number };
  senhaErradaRecusada: boolean;
  arquivo: { tamanho: number; cabecalhoSqlitePuro: boolean; textoClinicoVisivel: boolean };
  persistente: boolean | null;
}

async function etapa1(): Promise<ResultadoEtapa1> {
  resumo.textContent = '';
  log.textContent = '';
  const info = await pedir({ tipo: 'info' });
  escrever(`SQLite ${info.sqlite} · SQLite3MC ${info.sqlite3mc} · VFS ${info.vfs}`);
  const persistente = (await navigator.storage?.persist?.()) ?? null;
  escrever(`Armazenamento persistente concedido: ${persistente}`);

  const chaveHex = novaChaveHex();
  const criar = await pedir<ResultadoEtapa1['criar']>({ tipo: 'criar', chaveHex, total: 1000 });
  escrever(
    `Criou ${criar.total} pacientes: abrir ${criar.msAbrir} ms, gravar ${criar.msGravar} ms`,
  );
  localStorage.setItem(CHAVE_LS, chaveHex);

  const abrir = await pedir<ResultadoEtapa1['abrir']>({ tipo: 'abrir', chaveHex });
  escrever(`Reabriu: abrir ${abrir.msAbrir} ms, lista de ${abrir.total} em ${abrir.msLista} ms`);
  marcar(abrir.total === 1000, `Gravou e leu de volta ${abrir.total} pacientes`);
  marcar(abrir.msLista < 100, `Lista completa em ${abrir.msLista} ms (meta: menos de 100 ms)`);

  let senhaErradaRecusada = false;
  try {
    await pedir({ tipo: 'abrir', chaveHex: novaChaveHex() });
  } catch (e) {
    senhaErradaRecusada = true;
    escrever(`Chave errada recusada: ${(e as Error).message}`);
  }
  marcar(senhaErradaRecusada, 'Com a chave errada o banco não abre');

  const arquivo = await pedir<ResultadoEtapa1['arquivo']>({ tipo: 'conferirArquivo' });
  escrever(`Arquivo no OPFS: ${arquivo.tamanho} bytes`);
  marcar(
    !arquivo.cabecalhoSqlitePuro && !arquivo.textoClinicoVisivel,
    'O arquivo gravado é ilegível sem a chave (nem cabeçalho nem texto aparecem)',
  );
  // Não é falha da prova: o navegador só concede "persistente" a sites instalados como app ou
  // muito usados. Numa página de teste aberta uma vez, o normal é negar.
  avisar(
    persistente === true
      ? 'O navegador já aceitou guardar os dados de forma persistente'
      : 'Aviso, não é erro: o navegador ainda não marcou estes dados como persistentes. Ele só faz isso com o app instalado na tela inicial',
  );
  escrever('Agora feche esta aba (ou o navegador), abra de novo e toque na Etapa 2.');
  (document.querySelector('#etapa2') as HTMLButtonElement).disabled = false;
  return { info, criar, abrir, senhaErradaRecusada, arquivo, persistente };
}

async function etapa2(): Promise<{ total: number; msAbrir: number; msLista: number }> {
  resumo.textContent = '';
  const chaveHex = localStorage.getItem(CHAVE_LS);
  if (!chaveHex) throw new Error('Rode a etapa 1 primeiro');
  const r = await pedir<{ total: number; msAbrir: number; msLista: number }>({
    tipo: 'abrir',
    chaveHex,
  });
  marcar(r.total === 1000, `Depois de fechar e reabrir, os ${r.total} pacientes continuam lá`);
  marcar(r.msLista < 100, `Lista completa em ${r.msLista} ms (abrir com a chave: ${r.msAbrir} ms)`);
  return r;
}

async function apagar(): Promise<void> {
  await pedir({ tipo: 'apagar' });
  localStorage.removeItem(CHAVE_LS);
  resumo.textContent = '';
  log.textContent = 'Banco de teste apagado.';
}

function botao(seletor: string, fn: () => Promise<unknown>) {
  document
    .querySelector(seletor)
    ?.addEventListener('click', () =>
      fn().catch((e: Error) => marcar(false, `Erro: ${e.message}`)),
    );
}
botao('#etapa1', etapa1);
botao('#etapa2', etapa2);
botao('#apagar', apagar);
if (localStorage.getItem(CHAVE_LS)) {
  (document.querySelector('#etapa2') as HTMLButtonElement).disabled = false;
}

// Usado pelos testes automáticos (Playwright).
Object.assign(window, { prova1: { etapa1, etapa2, apagar } });
