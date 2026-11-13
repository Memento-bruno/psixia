// Licenças de mentira para os testes de tela (o build dos testes confere com a chave pública de
// CHAVE_DOS_TESTES, em src/app/licencaAssinada.ts). Esta chave não vale no site: lá a chave é outra
// e a privada fica só no Worker.
import type { BrowserContext } from '@playwright/test';

const CHAVE_PRIVADA_DE_TESTE: JsonWebKey = {
  kty: 'EC',
  crv: 'P-256',
  x: 'UlZbh9iA8L-yV9Wb0QjnvM2_BNrDXE2E6vHj8qQZkXQ',
  y: 'GA_60e_WHnbDfw_DGYd3b3ETlSgXl2kYz3A4z_C4o3M',
  d: 'UQ85g4_Dh2YXKfOWKeHCJrlPeSYbNvIgb4VBYuy3hnI',
};

const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64url');

export async function licencaDeTeste(ate: number, tipo: 'teste' | 'pago' | 'cortesia' = 'teste') {
  const chave = await crypto.subtle.importKey(
    'jwk',
    CHAVE_PRIVADA_DE_TESTE,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const corpo = b64(
    new TextEncoder().encode(
      JSON.stringify({ v: 1, e: 'psicologa@exemplo.com', ate, tipo, em: Date.now() }),
    ),
  );
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    chave,
    new TextEncoder().encode(corpo),
  );
  return `${corpo}.${b64(new Uint8Array(sig))}`;
}

export type ServidorDeLicenca = {
  ate: number;
  tipo: 'teste' | 'pago' | 'cortesia';
  doisFatores: boolean;
  codigoCerto: string;
  conferencias: number;
};

/** O /api/licenca e o /api/2fa do Worker, simulados no navegador do teste. */
export async function simularLicenca(contexto: BrowserContext, s: ServidorDeLicenca) {
  await contexto.route('**/api/licenca', async (route) =>
    route.fulfill({
      json: {
        licenca: await licencaDeTeste(s.ate, s.tipo),
        situacao: { diasTeste: 60, doisFatores: s.doisFatores },
        planos: [
          { anos: 1, valor: 100 },
          { anos: 2, valor: 150 },
          { anos: 3, valor: 200 },
        ],
        vendas: true,
      },
    }),
  );
  await contexto.route('**/api/2fa/conferir', async (route) => {
    s.conferencias += 1;
    const { codigo } = route.request().postDataJSON() as { codigo: string };
    await route.fulfill({ json: { ligado: s.doisFatores, ok: codigo === s.codigoCerto } });
  });
}
