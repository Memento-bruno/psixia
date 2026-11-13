// A licença assinada (13/11): conferir a assinatura do servidor sem internet. Sem nada do app
// (banco, conta), para os testes do servidor usarem também.

/** A chave pública das licenças (a privada fica só no Worker, segredo LICENCA_CHAVE). */
const CHAVE_DO_SITE: JsonWebKey = {
  kty: 'EC',
  crv: 'P-256',
  x: 'NSj85DJ64EyuWTAyThWB0W4XQlTlMFArHFF_PHNifdQ',
  y: 'YFhwsnVjIudr3TH_7IBlkh_C03ewIzTboDMmv3W0xXU',
};
/**
 * Só no build dos testes de tela: uma chave de mentira, cuja privada fica em
 * tests/licenca-teste.ts (pública de propósito; não vale no site).
 */
const CHAVE_DOS_TESTES: JsonWebKey = {
  kty: 'EC',
  crv: 'P-256',
  x: 'UlZbh9iA8L-yV9Wb0QjnvM2_BNrDXE2E6vHj8qQZkXQ',
  y: 'GA_60e_WHnbDfw_DGYd3b3ETlSgXl2kYz3A4z_C4o3M',
};
export const CHAVE_PUBLICA: JsonWebKey =
  typeof __TESTE__ !== 'undefined' && __TESTE__ ? CHAVE_DOS_TESTES : CHAVE_DO_SITE;

export type TipoLicenca = 'teste' | 'pago' | 'cortesia';
export type Licenca = { e: string; ate: number; tipo: TipoLicenca; em: number };
export type Plano = { anos: number; valor: number };

function deBase64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

/** Confere a assinatura e devolve o que a licença diz (null se alguém mexeu nela). */
export async function conferirLicenca(
  token: string,
  chave: JsonWebKey = CHAVE_PUBLICA,
): Promise<Licenca | null> {
  try {
    const [corpo, assinatura] = token.split('.');
    if (!corpo || !assinatura) return null;
    const publica = await crypto.subtle.importKey(
      'jwk',
      chave,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publica,
      deBase64url(assinatura) as BufferSource,
      new TextEncoder().encode(corpo),
    );
    if (!ok) return null;
    const l = JSON.parse(new TextDecoder().decode(deBase64url(corpo))) as Licenca & { v: number };
    if (l.v !== 1 || typeof l.ate !== 'number' || typeof l.e !== 'string') return null;
    return { e: l.e, ate: l.ate, tipo: l.tipo, em: l.em };
  } catch {
    return null;
  }
}
