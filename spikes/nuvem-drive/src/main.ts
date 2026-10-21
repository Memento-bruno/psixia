import {
  concluirLogin,
  enderecoDeVolta,
  irParaLogin,
  type Provedor,
  sair,
  tokenSalvo,
} from './entrar';
import { GoogleDrive, OneDrive, type PastaRemota } from './nuvens';
import { apagarMeus, chaveDaFrase, idaEVolta, type ResultadoIdaEVolta } from './prova';

function elemento<T extends HTMLElement>(seletor: string): T {
  const el = document.querySelector<T>(seletor);
  if (!el) throw new Error(`Elemento ${seletor} não encontrado`);
  return el;
}
const resumo = elemento<HTMLDivElement>('#resumo');
const campos = {
  google: elemento<HTMLInputElement>('#id-google'),
  microsoft: elemento<HTMLInputElement>('#id-microsoft'),
  frase: elemento<HTMLInputElement>('#frase'),
};
const NOMES: Record<Provedor, string> = { google: 'Google Drive', microsoft: 'OneDrive' };

const ler = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const guardar = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // Sem armazenamento local a prova funciona igual; só não lembra os campos.
  }
};

// Os IDs de cliente são públicos (aparecem no endereço de login). Os do Bruno já vêm na página;
// um ID colado em "Configuração" tem preferência.
const ID_GOOGLE = '488077956480-vskubo6djb9gi6ek5lcpsmoht99gv0oc.apps.googleusercontent.com';
const ID_MICROSOFT = '977b9d38-27c7-4a94-95bf-40ed054935f4';
campos.google.value =
  ler('prova2-id-google') ||
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ||
  ID_GOOGLE;
campos.microsoft.value =
  ler('prova2-id-microsoft') ||
  (import.meta.env.VITE_MS_CLIENT_ID as string | undefined) ||
  ID_MICROSOFT;
campos.frase.value = ler('prova2-frase') ?? 'psieasy-teste';
for (const [k, el] of Object.entries(campos)) {
  el.addEventListener('change', () =>
    guardar(`prova2-${k === 'frase' ? 'frase' : `id-${k}`}`, el.value.trim()),
  );
}

// Cada aparelho tem um nome inventado e fixo, que vira a subpasta dele na nuvem.
let aparelho = ler('prova2-aparelho');
if (!aparelho) {
  aparelho = `aparelho-${crypto.randomUUID().slice(0, 8)}`;
  guardar('prova2-aparelho', aparelho);
}
elemento('#aparelho').textContent = aparelho;
elemento('#volta').textContent = enderecoDeVolta();

const linha = (classe: string, texto: string) => {
  const p = document.createElement('p');
  p.className = classe;
  p.textContent = texto;
  resumo.append(p);
};
const marcar = (ok: boolean, texto: string) =>
  linha(ok ? 'ok' : 'falha', `${ok ? '✔' : '✘'} ${texto}`);
const avisar = (texto: string) => linha('aviso', `ℹ ${texto}`);

function pasta(provedor: Provedor, token: string): PastaRemota {
  return provedor === 'google' ? new GoogleDrive(token) : new OneDrive(token);
}

async function testar(provedor: Provedor, token?: string): Promise<ResultadoIdaEVolta | null> {
  const acesso = token ?? tokenSalvo(provedor);
  if (!acesso) {
    const id = campos[provedor].value.trim();
    if (!id) throw new Error(`Cole primeiro o ID do cliente do ${NOMES[provedor]}`);
    await irParaLogin(provedor, id);
    return null;
  }
  resumo.textContent = '';
  linha('', `Testando o ${NOMES[provedor]}…`);
  const chave = await chaveDaFrase(campos.frase.value);
  let r: ResultadoIdaEVolta;
  try {
    r = await idaEVolta(pasta(provedor, acesso), chave, aparelho ?? 'aparelho');
  } catch (e) {
    // Token vencido (1 hora no Google): esquece e pede para entrar de novo.
    if (/HTTP 401/.test((e as Error).message)) sair(provedor);
    throw e;
  }
  resumo.textContent = '';
  marcar(
    r.lidosDeVolta === r.gravados && r.conferem,
    `${NOMES[provedor]}: gravou ${r.gravados} pacotes cifrados e leu os ${r.lidosDeVolta} de volta, iguais`,
  );
  marcar(
    r.ilegivelNaNuvem,
    'Na nuvem os pacotes são ilegíveis (o nome do paciente inventado não aparece)',
  );
  linha(
    '',
    `Tempo médio: gravar ${r.msGravarMedio} ms por pacote, ler ${r.msLerMedio} ms; listar a pasta ${r.msListar} ms`,
  );
  if (r.outrosAparelhos.length) {
    marcar(
      true,
      `Leu e decifrou ${r.pacotesDeOutrosLidos} pacotes de outros aparelhos (${r.outrosAparelhos.map((o) => `${o.aparelho}: ${o.pacotes}`).join(', ')})`,
    );
  } else {
    avisar(
      'Ainda não há pacotes de outro aparelho. Rode também no outro aparelho, com a mesma conta e a mesma frase de teste, e depois toque de novo aqui.',
    );
  }
  return r;
}

async function apagar(provedor: Provedor): Promise<number> {
  const acesso = tokenSalvo(provedor);
  if (!acesso) throw new Error(`Entre primeiro no ${NOMES[provedor]}`);
  const n = await apagarMeus(pasta(provedor, acesso), aparelho ?? 'aparelho');
  resumo.textContent = '';
  linha('', `${NOMES[provedor]}: apagou ${n} pacotes deste aparelho.`);
  return n;
}

function atualizarBotoes() {
  for (const p of ['google', 'microsoft'] as const) {
    elemento(`#testar-${p}`).textContent = tokenSalvo(p)
      ? `Testar o ${NOMES[p]}`
      : `Entrar e testar o ${NOMES[p]}`;
  }
}

function botao(seletor: string, fn: () => Promise<unknown>) {
  elemento(seletor).addEventListener('click', () =>
    fn()
      .catch((e: Error) => marcar(false, `Erro: ${e.message}`))
      .finally(atualizarBotoes),
  );
}
botao('#testar-google', () => testar('google'));
botao('#testar-microsoft', () => testar('microsoft'));
botao('#apagar-google', () => apagar('google'));
botao('#apagar-microsoft', () => apagar('microsoft'));
atualizarBotoes();

// Voltando da tela de login: já roda o teste daquele provedor.
concluirLogin()
  .then((p) => p && testar(p))
  .catch((e: Error) => marcar(false, `Erro no login: ${e.message}`))
  .finally(atualizarBotoes);

// Usado pelos testes automáticos (Playwright), com a nuvem simulada.
Object.assign(window, { prova2: { testar, apagar, aparelho } });
