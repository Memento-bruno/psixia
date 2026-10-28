// Digital, rosto ou Windows Hello (ADR 0005): uma passkey do aparelho com a extensão PRF devolve 32
// bytes secretos, sempre iguais para o mesmo "sal", e só depois de reconhecer o dono. O worker usa
// esses bytes para embrulhar a chave dos dados. Sem ela, o app abre entrando na conta.

const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const deB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

type ResultadoPrf = { enabled?: boolean; results?: { first?: ArrayBuffer } };
const prfDe = (c: PublicKeyCredential) =>
  (c.getClientExtensionResults() as { prf?: ResultadoPrf }).prf;

export class SemPrf extends Error {
  constructor() {
    super(
      'Este aparelho criou a chave de acesso, mas não entrega o segredo que o Psixia precisa (PRF). Continue entrando pela conta.',
    );
    this.name = 'SemPrf';
  }
}

/** O aparelho tem digital, rosto ou Windows Hello que o navegador pode usar. */
export async function aparelhoTemBiometria(): Promise<boolean> {
  try {
    return (
      typeof PublicKeyCredential !== 'undefined' &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch {
    return false;
  }
}

/** Pede a digital/rosto e devolve o segredo PRF desta passkey. */
export async function lerSegredo(id: string, sal: string): Promise<ArrayBuffer> {
  const c = (await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: deB64(id) }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: deB64(sal) } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  const segredo = c && prfDe(c)?.results?.first;
  if (!segredo) throw new SemPrf();
  return segredo;
}

/** Cria a passkey deste aparelho e já devolve o segredo (às vezes com um segundo toque). */
export async function criarPasskey(): Promise<{ id: string; sal: string; prf: ArrayBuffer }> {
  const sal = b64(crypto.getRandomValues(new Uint8Array(32)));
  const c = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Psixia' },
      user: {
        id: crypto.getRandomValues(new Uint8Array(16)),
        name: 'Psixia',
        displayName: 'Psixia neste aparelho',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'required',
        userVerification: 'required',
      },
      extensions: { prf: { eval: { first: deB64(sal) } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!c) throw new Error('A chave de acesso não foi criada.');
  const id = b64(c.rawId);
  const prf = prfDe(c);
  if (prf?.enabled === false) throw new SemPrf();
  const segredo = prf?.results?.first ?? (await lerSegredo(id, sal));
  return { id, sal, prf: segredo };
}

/** Cancelou o pedido da digital (fechou a janela do aparelho): não é erro para mostrar. */
export const cancelou = (e: unknown) => (e as Error)?.name === 'NotAllowedError';
