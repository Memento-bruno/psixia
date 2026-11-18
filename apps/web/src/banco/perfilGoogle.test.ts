// Perfil no Google (briefing 2, 06/11): o que a psicóloga guarda no assistente fica no banco e
// chega ao outro aparelho. Só dados INVENTADOS.
import { prontoCaixa } from '@psixia/crypto/caixa';
import { aplicarMigracoes, type Banco } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aparelhoVazio,
  entrar,
  foto,
  novaNuvem,
  sincronizarTodos,
} from '../../../../packages/sync/tests/apoio';
import { obterPerfilGoogle, PERFIL_GOOGLE_VAZIO, salvarPerfilGoogle } from './perfilGoogle';

beforeAll(prontoCaixa);

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

describe('Perfil no Google no banco', () => {
  it('grava só o que mudou e ignora valores estranhos', () => {
    const b = novo();
    expect(obterPerfilGoogle(b)).toEqual(PERFIL_GOOGLE_VAZIO);
    salvarPerfilGoogle(b, { modalidade: 'ambos', servicos: ['adultos', 'adultos', 'online'] });
    salvarPerfilGoogle(b, { temas: '  adultos, luto  ', fotos: ['perfil'] });
    expect(obterPerfilGoogle(b)).toEqual({
      descricao: null,
      temas: 'adultos, luto',
      modalidade: 'ambos',
      servicos: ['adultos', 'online'],
      fotos: ['perfil'],
    });
    salvarPerfilGoogle(b, { descricao: 'Texto revisado.' });
    salvarPerfilGoogle(b, {
      modalidade: 'qualquer' as never,
      descricao: '   ',
    });
    const p = obterPerfilGoogle(b);
    expect(p.modalidade).toBeNull();
    expect(p.descricao).toBeNull();
    expect(p.servicos).toEqual(['adultos', 'online']);
  });

  it('chega ao outro aparelho', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio('senha de teste 123', 'PC');
    const cel = await entrar('Celular', nuvem, 'senha de teste 123');
    salvarPerfilGoogle(pc.banco, {
      descricao: 'Psicóloga Exemplo, CRP 06/123456.',
      fotos: ['logo'],
    });
    await sincronizarTodos([pc, cel]);
    expect(foto(cel)).toEqual(foto(pc));
    expect(obterPerfilGoogle(cel.banco).descricao).toBe('Psicóloga Exemplo, CRP 06/123456.');
    expect(obterPerfilGoogle(cel.banco).fotos).toEqual(['logo']);
  });
});
