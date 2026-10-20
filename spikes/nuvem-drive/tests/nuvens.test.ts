import { describe, expect, test } from 'vitest';
import { GoogleDrive, OneDrive, type PastaRemota } from '../src/nuvens';
import { apagarMeus, caminhoPacote, chaveDaFrase, cifrar, decifrar, idaEVolta } from '../src/prova';
import { NuvemFalsa, TOKEN_VALIDO } from './nuvem-falsa';

const provedores: [string, (n: NuvemFalsa, token?: string) => PastaRemota][] = [
  ['Google Drive', (n, t = TOKEN_VALIDO) => new GoogleDrive(t, n.fetch)],
  ['OneDrive', (n, t = TOKEN_VALIDO) => new OneDrive(t, n.fetch)],
];

describe.each(provedores)('%s', (_nome, criar) => {
  test('dois aparelhos gravam, leem de volta e leem os pacotes um do outro', async () => {
    const nuvem = new NuvemFalsa();
    const chave = await chaveDaFrase('frase igual');
    const a = await idaEVolta(criar(nuvem), chave, 'aparelho-a', 5);
    expect(a).toMatchObject({
      gravados: 5,
      lidosDeVolta: 5,
      conferem: true,
      ilegivelNaNuvem: true,
    });
    expect(a.outrosAparelhos).toEqual([]);

    const b = await idaEVolta(criar(nuvem), chave, 'aparelho-b', 4);
    expect(b).toMatchObject({ lidosDeVolta: 4, conferem: true, pacotesDeOutrosLidos: 3 });
    expect(b.outrosAparelhos).toEqual([{ aparelho: 'aparelho-a', pacotes: 5 }]);

    // A numeração continua de onde parou, sem sobrescrever pacote antigo.
    const a2 = await idaEVolta(criar(nuvem), chave, 'aparelho-a', 2);
    expect(a2.lidosDeVolta).toBe(2);
    const caminhos = (await criar(nuvem).listar('prova-2/alteracoes/')).map((x) => x.caminho);
    expect(caminhos).toContain(caminhoPacote('aparelho-a', 7));
    expect(caminhos).toHaveLength(11);
  });

  test('apagar leva só os pacotes deste aparelho', async () => {
    const nuvem = new NuvemFalsa();
    const chave = await chaveDaFrase('x');
    await idaEVolta(criar(nuvem), chave, 'aparelho-a', 3);
    await idaEVolta(criar(nuvem), chave, 'aparelho-b', 2);
    expect(await apagarMeus(criar(nuvem), 'aparelho-a')).toBe(3);
    const resto = await criar(nuvem).listar('prova-2/alteracoes/');
    expect(resto.map((x) => x.caminho)).toEqual([
      caminhoPacote('aparelho-b', 1),
      caminhoPacote('aparelho-b', 2),
    ]);
  });

  test('frase diferente não abre os pacotes do outro aparelho', async () => {
    const nuvem = new NuvemFalsa();
    await idaEVolta(criar(nuvem), await chaveDaFrase('uma'), 'aparelho-a', 1);
    await expect(
      idaEVolta(criar(nuvem), await chaveDaFrase('outra'), 'aparelho-b', 1),
    ).rejects.toThrow();
  });

  test('token vencido vira erro HTTP 401', async () => {
    await expect(criar(new NuvemFalsa(), 'vencido').listar('prova-2/')).rejects.toThrow('HTTP 401');
  });
});

test('pacote movido de lugar não decifra (o caminho é dado associado)', async () => {
  const chave = await chaveDaFrase('x');
  const c = caminhoPacote('a', 1);
  const dados = await cifrar(chave, c, 'oi');
  expect(await decifrar(chave, c, dados)).toBe('oi');
  await expect(decifrar(chave, caminhoPacote('a', 2), dados)).rejects.toThrow();
});
