import { describe, expect, it } from 'vitest';
import { AVISO_VERSAO_NOVA, carregarModulo, ehFalhaAoCarregar } from './carregarModulo';

describe('carregarModulo', () => {
  it('reconhece a falha de cada navegador', () => {
    expect(
      ehFalhaAoCarregar(
        new TypeError(
          'Failed to fetch dynamically imported module: https://x/app/assets/pdf-BichOckc.js',
        ),
      ),
    ).toBe(true);
    expect(ehFalhaAoCarregar(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(ehFalhaAoCarregar(new TypeError('error loading dynamically imported module'))).toBe(
      true,
    );
    expect(ehFalhaAoCarregar(new Error('outra coisa'))).toBe(false);
  });

  it('troca a falha pelo aviso e deixa os outros erros como estão', async () => {
    await expect(
      carregarModulo(() =>
        Promise.reject(new TypeError('Failed to fetch dynamically imported module: x')),
      ),
    ).rejects.toThrow(AVISO_VERSAO_NOVA);
    await expect(carregarModulo(() => Promise.reject(new Error('sem fonte')))).rejects.toThrow(
      'sem fonte',
    );
    await expect(carregarModulo(() => Promise.resolve(42))).resolves.toBe(42);
  });
});
