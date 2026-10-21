// Aparelho perdido: desligado por outro, fica sem a chave nova e o que ele ainda mandar é ignorado.
import { prontoCaixa } from '@psieasy/crypto/caixa';
import { novoKit } from '@psieasy/crypto/kit';
import { beforeAll, describe, expect, it } from 'vitest';
import { baixarConsultorio, cofreDaNuvem, guardarChaveDoKit } from '../src';
import {
  aparelhoVazio,
  criarPaciente,
  editar,
  entrar,
  foto,
  ler,
  novaNuvem,
  sincronizarTodos,
} from './apoio';

beforeAll(prontoCaixa);

const SENHA = 'senha de teste 123';

describe('desligar um aparelho perdido', () => {
  it('chave nova para quem fica; o perdido não lê mais e o que ele mandar é ignorado', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    const paciente = criarPaciente(pc, 'Paciente Sintético');
    const kit = await novoKit();
    guardarChaveDoKit(pc.banco, kit.chave);
    await pc.sync.criarConsultorio(SENHA, 'PC');
    const celular = await entrar('Celular', nuvem, SENHA);
    const notebook = await entrar('Notebook', nuvem, SENHA);
    await sincronizarTodos([pc, celular, notebook]);
    const idCelular = celular.banco.all<{ id: string }>(
      "SELECT id FROM dispositivos WHERE nome = 'Celular'",
    )[0]?.id as string;

    await pc.sync.desligarAparelho(idCelular, SENHA);
    const cofre = await cofreDaNuvem(nuvem);
    expect(cofre?.motivo).toBe('chave');

    // Quem fica continua sincronizando com a chave nova.
    editar(pc, 'pacientes', paciente, 'email', 'depois@exemplo.com');
    await sincronizarTodos([pc, notebook]);
    expect(ler(notebook, 'pacientes', paciente)?.email).toBe('depois@exemplo.com');
    expect(foto(notebook)).toEqual(foto(pc));

    // O perdido: não recebe a chave nova, e o que ele grava com a antiga não entra.
    await expect(celular.sync.sincronizar()).rejects.toMatchObject({ codigo: 'desligado' });
    editar(celular, 'pacientes', paciente, 'nome', 'Alterado no aparelho perdido');
    await celular.sync.enviar();
    await sincronizarTodos([pc, notebook]);
    expect(ler(pc, 'pacientes', paciente)?.nome).toBe('Paciente Sintético');
    expect(ler(notebook, 'pacientes', paciente)?.nome).toBe('Paciente Sintético');

    // Aparelho novo entra com a senha, já na chave nova; o kit antigo não serve mais.
    const tablet = await entrar('Tablet', nuvem, SENHA);
    await tablet.sync.sincronizar();
    expect(ler(tablet, 'pacientes', paciente)?.email).toBe('depois@exemplo.com');
    await expect(baixarConsultorio(nuvem, { kit: kit.chave })).rejects.toMatchObject({
      codigo: 'sem_kit',
    });
  });

  it('não desliga a si mesmo nem um aparelho que não existe', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(SENHA, 'PC');
    const eu = pc.banco.all<{ id: string }>('SELECT id FROM dispositivos')[0]?.id as string;
    await expect(pc.sync.desligarAparelho(eu, SENHA)).rejects.toMatchObject({
      codigo: 'aparelho_invalido',
    });
    await expect(pc.sync.desligarAparelho('0000000000000000', SENHA)).rejects.toMatchObject({
      codigo: 'aparelho_invalido',
    });
  });
});
