import { describe, expect, it } from 'vitest';
import { abrirCofre, criarCofre, hex, SenhaErrada, trocarSenha } from '../src';

// Parâmetros leves só para o teste ser rápido; o app usa ARGON2_PADRAO.
const LEVE = { ops: 1, mem: 8 * 1024 * 1024 };

describe('cofre de chaves', () => {
  it('abre com a senha certa e devolve a mesma chave', async () => {
    const { cofre, chaveDados } = await criarCofre('senha boa 123', LEVE);
    expect(chaveDados).toHaveLength(32);
    expect(hex(await abrirCofre(cofre, 'senha boa 123'))).toBe(hex(chaveDados));
  });

  it('recusa a senha errada', async () => {
    const { cofre } = await criarCofre('senha boa 123', LEVE);
    await expect(abrirCofre(cofre, 'senha boa 124')).rejects.toBeInstanceOf(SenhaErrada);
  });

  it('o cofre guardado não contém a chave nem a senha', async () => {
    const { cofre, chaveDados } = await criarCofre('senha boa 123', LEVE);
    const texto = JSON.stringify(cofre);
    expect(texto).not.toContain(hex(chaveDados));
    expect(texto).not.toContain('senha boa');
  });

  it('cada cofre tem sal próprio', async () => {
    const a = await criarCofre('senha boa 123', LEVE);
    const b = await criarCofre('senha boa 123', LEVE);
    expect(a.cofre.kdf.sal).not.toBe(b.cofre.kdf.sal);
  });

  it('trocar a senha mantém a chave dos dados (o banco não precisa ser recifrado)', async () => {
    const { cofre, chaveDados } = await criarCofre('senha antiga 1', LEVE);
    const novo = await trocarSenha(cofre, 'senha antiga 1', 'senha nova 22', LEVE);
    expect(hex(await abrirCofre(novo, 'senha nova 22'))).toBe(hex(chaveDados));
    await expect(abrirCofre(novo, 'senha antiga 1')).rejects.toBeInstanceOf(SenhaErrada);
    await expect(trocarSenha(cofre, 'errada!!', 'outra senha', LEVE)).rejects.toBeInstanceOf(
      SenhaErrada,
    );
  });

  it('senha curta é recusada', async () => {
    await expect(criarCofre('1234567', LEVE)).rejects.toThrow(/8 caracteres/);
  });

  it('acentos digitados de jeitos diferentes valem a mesma senha', async () => {
    const { cofre, chaveDados } = await criarCofre('psicóloga1', LEVE);
    const decomposta = 'psicóloga1';
    expect(hex(await abrirCofre(cofre, decomposta))).toBe(hex(chaveDados));
  });
});

describe('cofre mexido', () => {
  it('recusa parâmetros do Argon2id fora dos limites antes de gastar memória', async () => {
    const { cofre } = await criarCofre('senha boa 123', LEVE);
    const pesado = { ...cofre, kdf: { ...cofre.kdf, mem: 4 * 1024 * 1024 * 1024 } };
    await expect(abrirCofre(pesado, 'senha boa 123')).rejects.toThrow('fora do esperado');
    const fracionado = { ...cofre, kdf: { ...cofre.kdf, ops: 1.5 } };
    await expect(abrirCofre(fracionado, 'senha boa 123')).rejects.toThrow('fora do esperado');
  });
});
