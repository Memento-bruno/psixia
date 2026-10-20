// A extensão PRF faz a passkey devolver 32 bytes secretos e sempre iguais para o mesmo "sal".
// Desses bytes sai uma chave (HKDF) que embrulha a chave dos dados. Sem a digital/rosto do
// dono, o autenticador não devolve os bytes, e a chave dos dados não sai do embrulho.
// Onde o aparelho não suporta PRF, o app usa só a senha (que é obrigatória de qualquer jeito).

const LS = 'psieasy-prova4';
const SAL = new TextEncoder().encode('psieasy/prova4/prf-sal/v1');

interface Guardado {
  credencial: string; // base64url
  embrulho?: string; // chave dos dados cifrada (base64url), quando o PRF funcionou
  iv?: string;
  conferencia?: string; // hash da chave dos dados, para provar que voltou igual
}

const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const deB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

function ler(): Guardado | null {
  const s = localStorage.getItem(LS);
  return s ? (JSON.parse(s) as Guardado) : null;
}

function marcar(ok: boolean, texto: string) {
  const p = document.createElement('p');
  p.className = ok ? 'ok' : 'falha';
  p.textContent = `${ok ? '✔' : '✘'} ${texto}`;
  document.querySelector('#resumo')?.append(p);
}

type ResultadoPrf = { enabled?: boolean; results?: { first?: ArrayBuffer } };
const prfDe = (c: PublicKeyCredential) =>
  (c.getClientExtensionResults() as { prf?: ResultadoPrf }).prf;

async function chaveDoPrf(segredo: ArrayBuffer): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', segredo, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(),
      info: new TextEncoder().encode('psieasy-kek'),
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function pedirPrf(credencial: string): Promise<ArrayBuffer | undefined> {
  const c = (await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: deB64(credencial) }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: SAL } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential;
  return prfDe(c)?.results?.first;
}

export interface ResultadoCriar {
  prfHabilitado: boolean | undefined;
  cofreCriado: boolean;
}

async function criar(): Promise<ResultadoCriar> {
  document.querySelector('#resumo')?.replaceChildren();
  const c = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'PsiEasy (teste)' },
      user: {
        id: crypto.getRandomValues(new Uint8Array(16)),
        name: 'teste@psieasy',
        displayName: 'Teste PsiEasy',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      extensions: { prf: { eval: { first: SAL } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential;
  const prf = prfDe(c);
  const guardado: Guardado = { credencial: b64(c.rawId) };
  marcar(true, 'Chave de acesso criada');
  marcar(prf?.enabled === true, `O aparelho suporta PRF: ${prf?.enabled ?? 'não informou'}`);

  // Alguns aparelhos já devolvem o segredo na criação; os outros exigem um segundo toque.
  const segredo =
    prf?.results?.first ?? (prf?.enabled ? await pedirPrf(guardado.credencial) : undefined);
  if (segredo) {
    const dek = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const embrulho = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      await chaveDoPrf(segredo),
      dek,
    );
    guardado.embrulho = b64(embrulho);
    guardado.iv = b64(iv);
    guardado.conferencia = b64(await crypto.subtle.digest('SHA-256', dek));
  }
  marcar(!!segredo, segredo ? 'Cofre de teste criado' : 'Sem PRF: aqui o app usaria só a senha');
  localStorage.setItem(LS, JSON.stringify(guardado));
  return { prfHabilitado: prf?.enabled, cofreCriado: !!segredo };
}

async function destravar(): Promise<{ destravou: boolean }> {
  document.querySelector('#resumo')?.replaceChildren();
  const g = ler();
  if (!g?.embrulho || !g.iv || !g.conferencia) {
    marcar(false, 'Não há cofre com PRF neste aparelho (rode o passo 1)');
    return { destravou: false };
  }
  const segredo = await pedirPrf(g.credencial);
  if (!segredo) {
    marcar(false, 'O aparelho não devolveu o segredo PRF');
    return { destravou: false };
  }
  const dek = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: deB64(g.iv) },
    await chaveDoPrf(segredo),
    deB64(g.embrulho),
  );
  const igual = b64(await crypto.subtle.digest('SHA-256', dek)) === g.conferencia;
  marcar(igual, igual ? 'Cofre destravado com a digital/rosto' : 'A chave voltou diferente');
  return { destravou: igual };
}

function botao(seletor: string, fn: () => Promise<unknown>) {
  document
    .querySelector(seletor)
    ?.addEventListener('click', () =>
      fn().catch((e: Error) => marcar(false, `Erro: ${e.name}: ${e.message}`)),
    );
}
botao('#criar', criar);
botao('#destravar', destravar);
botao('#apagar', async () => {
  localStorage.removeItem(LS);
  document.querySelector('#resumo')?.replaceChildren();
});

Object.assign(window, { prova4: { criar, destravar } });
