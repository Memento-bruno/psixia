// Senha e kit de recuperação do consultório: trocados num aparelho, chegam aos outros pela nuvem.
import { cofreDaChave, SenhaErrada } from '@psieasy/crypto';
import { prontoCaixa } from '@psieasy/crypto/caixa';
import { desembrulhar, EmbrulhoErrado, embrulhar } from '@psieasy/crypto/embrulho';
import { novoKit } from '@psieasy/crypto/kit';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  baixarConsultorio,
  chaveDaSincronizacao,
  cofreConhecido,
  cofreDaNuvem,
  guardarChaveDoKit,
  PASTA,
  pedirCofreNovo,
  senhaAlinhada,
  senhaTrocadaEmOutroAparelho,
} from '../src';
import {
  type Aparelho,
  ARGON2_RAPIDO,
  aparelhoVazio,
  criarPaciente,
  entrar,
  novaNuvem,
} from './apoio';

beforeAll(prontoCaixa);

const SENHA = 'senha de teste 123';
const NOVA = 'senha nova de teste 456';

async function trocarSenhaNaNuvem(a: Aparelho, senha: string) {
  const chave = chaveDaSincronizacao(a.banco) as Uint8Array;
  pedirCofreNovo(a.banco, { senha: await cofreDaChave(chave, senha, ARGON2_RAPIDO) });
}

describe('kit de recuperação na nuvem', () => {
  it('kit feito antes de ligar a sincronização vale para entrar num aparelho novo sem a senha', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    criarPaciente(pc, 'Paciente Sintético');
    const kit = await novoKit();
    guardarChaveDoKit(pc.banco, kit.chave);
    await pc.sync.criarConsultorio(SENHA, 'PC');
    const e = await baixarConsultorio(nuvem, { kit: kit.chave });
    expect(e.chave).toEqual(chaveDaSincronizacao(pc.banco));
    const outro = await novoKit();
    await expect(baixarConsultorio(nuvem, { kit: outro.chave })).rejects.toBeInstanceOf(
      EmbrulhoErrado,
    );
  });

  it('kit feito no celular depois chega ao PC; consultório sem kit pede a senha', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(SENHA, 'PC');
    const celular = await entrar('Celular', nuvem, SENHA);
    const kit = await novoKit();
    await expect(baixarConsultorio(nuvem, { kit: kit.chave })).rejects.toMatchObject({
      codigo: 'sem_kit',
    });
    const chave = chaveDaSincronizacao(celular.banco) as Uint8Array;
    pedirCofreNovo(celular.banco, { kit: await embrulhar(chave, kit.chave) });
    await celular.sync.sincronizar();
    const r = await pc.sync.sincronizar();
    expect(r.senhaTrocada).toBe(false);
    const doPc = cofreConhecido(pc.banco)?.kit as string;
    expect(await desembrulhar(doPc, kit.chave)).toEqual(chaveDaSincronizacao(pc.banco));
    // A senha continua a mesma.
    await expect(baixarConsultorio(nuvem, { senha: SENHA })).resolves.toBeTruthy();
  });
});

describe('troca de senha', () => {
  it('senha trocada no PC: a nuvem passa a abrir só com a nova e o celular é avisado', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(SENHA, 'PC');
    const celular = await entrar('Celular', nuvem, SENHA);
    await trocarSenhaNaNuvem(pc, NOVA);
    expect((await pc.sync.sincronizar()).senhaTrocada).toBe(false);
    await expect(baixarConsultorio(nuvem, { senha: SENHA })).rejects.toBeInstanceOf(SenhaErrada);
    await expect(baixarConsultorio(nuvem, { senha: NOVA })).resolves.toBeTruthy();
    expect((await celular.sync.sincronizar()).senhaTrocada).toBe(true);
    // Avisa uma vez por troca, até o celular passar a usar a senha nova.
    expect(senhaTrocadaEmOutroAparelho(celular.banco)).toBe(true);
    senhaAlinhada(celular.banco);
    expect((await celular.sync.sincronizar()).senhaTrocada).toBe(false);
  });

  it('senha trocada no PC offline e kit feito no celular: a nuvem fica com as duas coisas', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(SENHA, 'PC');
    const celular = await entrar('Celular', nuvem, SENHA);
    await trocarSenhaNaNuvem(pc, NOVA);
    const kit = await novoKit();
    const chave = chaveDaSincronizacao(celular.banco) as Uint8Array;
    pedirCofreNovo(celular.banco, { kit: await embrulhar(chave, kit.chave) });
    await celular.sync.sincronizar();
    await pc.sync.sincronizar();
    const final = await cofreDaNuvem(nuvem);
    expect(final?.motivo).toBe('senha');
    await expect(baixarConsultorio(nuvem, { senha: NOVA })).resolves.toBeTruthy();
    await expect(baixarConsultorio(nuvem, { kit: kit.chave })).resolves.toBeTruthy();
  });

  it('cofre mexido na nuvem (sem a chave) é ignorado: nem kit nem senha trocam', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(SENHA, 'PC');
    const celular = await entrar('Celular', nuvem, SENHA);
    const antes = cofreConhecido(celular.banco);
    const atual = (await cofreDaNuvem(nuvem)) as NonNullable<typeof antes>;
    const intrusa = new Uint8Array(32).fill(7);
    const falso = {
      ...atual,
      senha: await cofreDaChave(intrusa, 'senha da intrusa', ARGON2_RAPIDO),
      motivo: 'senha',
      de: 'ffffffffffffffff',
    };
    const caminho = `${PASTA.cofres}${atual.chave}/${String(Date.now() + 60_000).padStart(15, '0')}.json`;
    await nuvem.gravar(caminho, new TextEncoder().encode(JSON.stringify(falso)));
    const r = await celular.sync.sincronizar();
    expect(r.senhaTrocada).toBe(false);
    expect(cofreConhecido(celular.banco)).toEqual(antes);
  });
});
