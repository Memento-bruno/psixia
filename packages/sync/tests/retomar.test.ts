// A internet cai no meio de criar o consultório (primeiro login, restaurar um backup): nada pode
// travar a conta. E a conta de um acesso só vale se for a do consultório deste aparelho.
import { prontoCaixa } from '@psixia/crypto/caixa';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  baixarConsultorio,
  chaveAtual,
  contaTemConsultorio,
  identidadeDoAparelho,
  PASTA,
} from '../src';
import { aparelhoVazio, criarPaciente, entrar, ler, novaNuvem } from './apoio';

beforeAll(prontoCaixa);

const CONTA = { conta: true } as const;

describe('criar o consultório com a internet caindo', () => {
  it('se o cofre não chega à nuvem, nada fica guardado aqui e dá para tentar de novo', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    nuvem.falhar = (op, caminho) => op === 'gravar' && caminho.startsWith(PASTA.cofres);
    await expect(pc.sync.criarConsultorio(CONTA, 'PC')).rejects.toThrow(/Falha simulada/);
    nuvem.falhar = null;
    expect(identidadeDoAparelho(pc.banco)).toBeNull();
    expect(chaveAtual(pc.banco)).toBeNull();
    await pc.sync.criarConsultorio(CONTA, 'PC');
    await expect(baixarConsultorio(nuvem, CONTA)).resolves.toBeTruthy();
  });

  it('se o retrato não chega, o cofre daqui já foi guardado e a próxima rodada manda o retrato', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    const id = criarPaciente(pc, 'Paciente Sintético');
    nuvem.falhar = (op, caminho) => op === 'gravar' && caminho.startsWith(PASTA.retratos);
    const guardados: string[] = [];
    await expect(
      pc.sync.criarConsultorio(CONTA, 'PC', {
        depoisDoCofre: () => {
          // O cofre da nuvem existe e este aparelho já tem a identidade e a chave.
          guardados.push(chaveAtual(pc.banco)?.id ?? 'sem chave');
        },
      }),
    ).rejects.toThrow(/Falha simulada/);
    nuvem.falhar = null;
    expect(guardados).toEqual([chaveAtual(pc.banco)?.id]);
    await expect(baixarConsultorio(nuvem, CONTA)).rejects.toMatchObject({ codigo: 'sem_retrato' });
    const r = await pc.sync.sincronizar();
    expect(r.retratoEnviado).toBe(true);
    const celular = await entrar('Celular', nuvem, CONTA);
    expect(ler(celular, 'pacientes', id)).toMatchObject({ nome: 'Paciente Sintético' });
  });
});

describe('a conta do acesso é a do consultório?', () => {
  it('só a pasta que tem o cofre da chave deste aparelho', async () => {
    const contaA = novaNuvem();
    const contaB = novaNuvem();
    const pc = aparelhoVazio('PC', contaA);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const outro = aparelhoVazio('Outro', contaB);
    await outro.sync.criarConsultorio(CONTA, 'Outro');
    const id = chaveAtual(pc.banco)?.id as string;
    expect(await contaTemConsultorio(contaA, id)).toBe(true);
    // Conta vazia, ou conta com outro consultório: não é a deste aparelho.
    expect(await contaTemConsultorio(novaNuvem(), id)).toBe(false);
    expect(await contaTemConsultorio(contaB, id)).toBe(false);
  });
});
