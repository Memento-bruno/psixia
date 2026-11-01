import sodium from 'libsodium-wrappers-sumo';
import { describe, expect, it } from 'vitest';
import {
  abrirBackup,
  abrirBackupComChave,
  BackupInvalido,
  lerCabecalhoBackup,
  montarBackup,
} from '../src/backup';
import { criarCofre, SenhaErrada, trocarSenha } from '../src/index';

// Parâmetros leves só para o teste ser rápido; o app usa ARGON2_PADRAO.
const LEVE = { ops: 1, mem: 8 * 1024 * 1024 };
const SENHA = 'senha de teste do backup';
const BANCO = new TextEncoder().encode('SQLite format 3\0 conteúdo inventado');

describe('arquivo de backup', () => {
  it('ida e volta com a senha certa', async () => {
    const { cofre, chaveDados } = await criarCofre(SENHA, LEVE);
    const arquivo = await montarBackup(
      { cofre },
      chaveDados,
      BANCO,
      new Date('2026-10-21T10:00:00Z'),
    );
    expect(lerCabecalhoBackup(arquivo).cabecalho.criadoEm).toBe('2026-10-21T10:00:00.000Z');
    // Nada do conteúdo aparece em claro no arquivo.
    expect(new TextDecoder().decode(arquivo)).not.toContain('inventado');
    const aberto = await abrirBackup(arquivo, SENHA);
    expect(aberto.banco).toEqual(BANCO);
    expect(aberto.chaveDados).toEqual(chaveDados);
  });

  it('backup de antes de 01/11 (começa com PSIEASY-BACKUP) continua abrindo', async () => {
    const { cofre, chaveDados } = await criarCofre(SENHA, LEVE);
    const novo = await montarBackup({ cofre }, chaveDados, BANCO);
    expect(new TextDecoder().decode(novo.subarray(0, 14))).toBe('PSIXIA-BACKUP\n');
    // Mesmo conteúdo com a marca antiga na frente, como os arquivos que já existem.
    const antiga = new TextEncoder().encode('PSIEASY-BACKUP\n');
    const resto = novo.subarray(14);
    const arquivo = new Uint8Array(antiga.length + resto.length);
    arquivo.set(antiga);
    arquivo.set(resto, antiga.length);
    const aberto = await abrirBackup(arquivo, SENHA);
    expect(aberto.banco).toEqual(BANCO);
  });

  it('senha errada, arquivo alterado e arquivo que não é backup', async () => {
    const { cofre, chaveDados } = await criarCofre(SENHA, LEVE);
    const arquivo = await montarBackup({ cofre }, chaveDados, BANCO);
    await expect(abrirBackup(arquivo, 'outra senha qualquer')).rejects.toBeInstanceOf(SenhaErrada);

    const alterado = arquivo.slice();
    alterado[alterado.length - 1] = (alterado.at(-1) ?? 0) ^ 1;
    await expect(abrirBackup(alterado, SENHA)).rejects.toBeInstanceOf(BackupInvalido);

    // Mexer no cabeçalho (a data, por exemplo) também é detectado.
    const texto = new TextDecoder().decode(arquivo);
    const i = texto.indexOf('"criadoEm":"') + 13;
    const cabecalhoAlterado = arquivo.slice();
    cabecalhoAlterado[i] = '9'.charCodeAt(0);
    await expect(abrirBackup(cabecalhoAlterado, SENHA)).rejects.toBeInstanceOf(BackupInvalido);

    await expect(abrirBackup(BANCO, SENHA)).rejects.toThrow('não é um backup');
    await expect(abrirBackup(arquivo.subarray(0, 30), SENHA)).rejects.toBeInstanceOf(
      BackupInvalido,
    );
  });

  it('depois de trocar a senha, o backup antigo abre com a senha antiga', async () => {
    const { cofre, chaveDados } = await criarCofre(SENHA, LEVE);
    const antigo = await montarBackup({ cofre }, chaveDados, BANCO);
    const novoCofre = await trocarSenha(cofre, SENHA, 'senha nova do teste', LEVE);
    const novo = await montarBackup({ cofre: novoCofre }, chaveDados, BANCO);
    expect((await abrirBackup(antigo, SENHA)).banco).toEqual(BANCO);
    expect((await abrirBackup(novo, 'senha nova do teste')).banco).toEqual(BANCO);
  });

  it('backup pela conta: abre com a chave dos dados, sem senha', async () => {
    await sodium.ready;
    const chaveDados = sodium.randombytes_buf(32);
    const conta = { provedor: 'google' as const, chave: 'abcdef0123456789', dados: 'embrulho' };
    const arquivo = await montarBackup({ conta }, chaveDados, BANCO);
    expect(lerCabecalhoBackup(arquivo).cabecalho.conta).toEqual(conta);
    expect((await abrirBackupComChave(arquivo, chaveDados)).banco).toEqual(BANCO);
    await expect(abrirBackup(arquivo, SENHA)).rejects.toThrow('abre pela conta');
    await expect(abrirBackupComChave(arquivo, sodium.randombytes_buf(32))).rejects.toBeInstanceOf(
      BackupInvalido,
    );
  });
});
