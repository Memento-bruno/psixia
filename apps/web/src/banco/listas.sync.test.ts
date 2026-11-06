// Listas de `configuracoes` mexidas em dois aparelhos sem internet: depois de sincronizar, nenhum
// item some (antes, a lista inteira era um valor só e vencia a última gravação).
import { prontoCaixa } from '@psixia/crypto/caixa';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type Aparelho,
  aparelhoVazio,
  configurar,
  criarPaciente,
  editar,
  entrar,
  foto,
  novaNuvem,
  sincronizarTodos,
} from '../../../../packages/sync/tests/apoio';
import {
  apagarCampanha,
  definirNaoContatar,
  obterCampanhas,
  registrarContatos,
  salvarCampanha,
  salvarCategorias,
} from './campanhas';
import { inativarAusentes, marcarReativado } from './inativacao';
import { migrarListasPorItem } from './listasPorItem';
import { palavrasIgnoradas, salvarPalavrasIgnoradas } from './palavras';

beforeAll(prontoCaixa);

const SENHA = 'senha de teste 123';
const HOJE = '2026-11-06';

async function doisAparelhos(preparar?: (pc: Aparelho) => void) {
  const nuvem = novaNuvem();
  const pc = aparelhoVazio('PC', nuvem);
  preparar?.(pc);
  await pc.sync.criarConsultorio(SENHA, 'PC');
  const cel = await entrar('Celular', nuvem, SENHA);
  cel.relogio.ms += 1000;
  return { pc, cel };
}

const naoContatar = (a: Aparelho) => Object.keys(obterCampanhas(a.banco).naoContatar).sort();

describe('listas em dois aparelhos sem internet', () => {
  it('"não contatar": o paciente marcado em cada aparelho fica marcado nos dois', async () => {
    const { pc, cel } = await doisAparelhos();
    definirNaoContatar(pc.banco, 'paciente-A', HOJE);
    definirNaoContatar(cel.banco, 'paciente-B', HOJE);
    await sincronizarTodos([pc, cel]);
    expect(naoContatar(pc)).toEqual(['paciente-A', 'paciente-B']);
    expect(naoContatar(cel)).toEqual(['paciente-A', 'paciente-B']);

    // Voltar a aceitar mensagens também vai para o outro aparelho, sem levar a marcação do outro.
    definirNaoContatar(pc.banco, 'paciente-A', null);
    definirNaoContatar(cel.banco, 'paciente-C', HOJE);
    await sincronizarTodos([pc, cel]);
    expect(naoContatar(pc)).toEqual(['paciente-B', 'paciente-C']);
    expect(naoContatar(cel)).toEqual(['paciente-B', 'paciente-C']);
    expect(foto(cel)).toEqual(foto(pc));
  });

  it('reativados à mão em cada aparelho: a regra dos 90 dias não inativa nenhum dos dois', async () => {
    let a = '';
    let b = '';
    const { pc, cel } = await doisAparelhos((pc) => {
      a = criarPaciente(pc, 'Paciente A');
      b = criarPaciente(pc, 'Paciente B');
      for (const id of [a, b]) editar(pc, 'pacientes', id, 'cadastrado_em', '2025-01-01');
    });
    marcarReativado(pc.banco, a, HOJE);
    marcarReativado(cel.banco, b, HOJE);
    await sincronizarTodos([pc, cel]);
    expect(inativarAusentes(pc.banco, HOJE)).toBe(0);
    expect(inativarAusentes(cel.banco, HOJE)).toBe(0);
  });

  it('contatos, campanhas, categorias e palavras ignoradas: ficam os dos dois', async () => {
    const { pc, cel } = await doisAparelhos();
    const campanha = (nome: string) => ({
      id: '',
      nome,
      publico: 'ativos' as const,
      assunto: '',
      texto: `Olá, {nome}! ${nome}.`,
    });
    registrarContatos(pc.banco, [
      { paciente: 'p1', campanha: 'inativos', canal: 'whatsapp', em: HOJE },
    ]);
    registrarContatos(cel.banco, [
      { paciente: 'p2', campanha: 'inativos', canal: 'email', em: HOJE },
    ]);
    const doPc = salvarCampanha(pc.banco, campanha('Do PC'));
    const doCel = salvarCampanha(cel.banco, campanha('Do celular'));
    apagarCampanha(pc.banco, 'ferias');
    apagarCampanha(cel.banco, 'inativos');
    const categorias = obterCampanhas(pc.banco).categorias;
    salvarCategorias(pc.banco, [...categorias, { id: 'cat-pc', nome: 'Do PC' }]);
    salvarCategorias(cel.banco, [...categorias, { id: 'cat-cel', nome: 'Do celular' }]);
    salvarPalavrasIgnoradas(pc.banco, ['ansiedade']);
    salvarPalavrasIgnoradas(cel.banco, ['trabalho']);

    await sincronizarTodos([pc, cel]);
    for (const a of [pc, cel]) {
      const e = obterCampanhas(a.banco);
      expect(e.contatos.map((c) => c.paciente).sort()).toEqual(['p1', 'p2']);
      const ids = e.campanhas.map((c) => c.id);
      expect(ids).toEqual(expect.arrayContaining([doPc, doCel]));
      expect(ids).not.toContain('ferias');
      expect(ids).not.toContain('inativos');
      expect(e.categorias.map((c) => c.id)).toEqual([
        ...categorias.map((c) => c.id),
        'cat-cel',
        'cat-pc',
      ]);
      expect(palavrasIgnoradas(a.banco)).toEqual(['ansiedade', 'trabalho']);
    }

    // Tirar uma palavra também vai para o outro aparelho.
    salvarPalavrasIgnoradas(cel.banco, ['trabalho']);
    await sincronizarTodos([pc, cel]);
    expect(palavrasIgnoradas(pc.banco)).toEqual(['trabalho']);
    expect(foto(cel)).toEqual(foto(pc));
  });
});

describe('listas guardadas inteiras pela versão anterior', () => {
  const linhas = (a: Aparelho) =>
    a.banco
      .all<{ chave: string; valor: string }>(
        "SELECT chave, valor FROM configuracoes WHERE chave LIKE 'campanhas.naoContatar%' ORDER BY chave",
      )
      .map((l) => `${l.chave}=${l.valor}`);

  it('migram ao abrir, uma vez só, iguais nos dois aparelhos, e convivem com um aparelho antigo', async () => {
    // O banco da versão anterior: a lista inteira numa linha só.
    const { pc, cel } = await doisAparelhos((pc) =>
      configurar(pc, 'campanhas.naoContatar', { 'paciente-A': '2026-10-01' }),
    );
    for (const a of [pc, cel]) {
      expect(naoContatar(a)).toEqual(['paciente-A']);
      expect(migrarListasPorItem(a.banco)).toBe(1);
      expect(migrarListasPorItem(a.banco)).toBe(0);
    }
    await sincronizarTodos([pc, cel]);
    expect(linhas(pc)).toEqual([
      'campanhas.naoContatar={"paciente-A":"2026-10-01"}',
      'campanhas.naoContatar:paciente-A="2026-10-01"',
    ]);
    expect(foto(cel)).toEqual(foto(pc));

    // O celular ainda está na versão anterior e grava a lista inteira por cima, sem o A (ele não
    // tinha recebido) e com o C. O PC, já na nova, marca o B.
    configurar(cel, 'campanhas.naoContatar', { 'paciente-C': HOJE });
    definirNaoContatar(pc.banco, 'paciente-B', HOJE);
    await sincronizarTodos([pc, cel]);
    // A nova versão vê os três, e grava a lista inteira com os três para a versão anterior ver.
    expect(naoContatar(pc)).toEqual(['paciente-A', 'paciente-B', 'paciente-C']);
    expect(naoContatar(cel)).toEqual(['paciente-A', 'paciente-B', 'paciente-C']);
    definirNaoContatar(pc.banco, 'paciente-A', null);
    await sincronizarTodos([pc, cel]);
    for (const a of [pc, cel]) {
      expect(naoContatar(a)).toEqual(['paciente-B', 'paciente-C']);
      expect(
        Object.keys(
          JSON.parse(
            a.banco.all<{ valor: string }>(
              "SELECT valor FROM configuracoes WHERE chave = 'campanhas.naoContatar'",
            )[0]?.valor ?? '{}',
          ),
        ).sort(),
      ).toEqual(['paciente-B', 'paciente-C']);
    }
    // Abrir de novo não traz de volta o que foi tirado nem duplica nada.
    for (const a of [pc, cel]) migrarListasPorItem(a.banco);
    await sincronizarTodos([pc, cel]);
    expect(naoContatar(pc)).toEqual(['paciente-B', 'paciente-C']);
    expect(foto(cel)).toEqual(foto(pc));
  });
});

describe('palavras ignoradas que vieram do app antigo', () => {
  it('a chave antiga da importação vira a lista do app, igual nos dois aparelhos', async () => {
    const { pc, cel } = await doisAparelhos((pc) =>
      configurar(pc, 'nuvem.palavras_ignoradas', ['paciente', 'sessão']),
    );
    for (const a of [pc, cel]) {
      expect(palavrasIgnoradas(a.banco)).toEqual([]);
      migrarListasPorItem(a.banco);
      expect(palavrasIgnoradas(a.banco)).toEqual(['paciente', 'sessão']);
    }
    await sincronizarTodos([pc, cel]);
    // Tirar uma delas fica tirado (a migração não traz de volta).
    salvarPalavrasIgnoradas(pc.banco, ['paciente']);
    migrarListasPorItem(pc.banco);
    await sincronizarTodos([pc, cel]);
    for (const a of [pc, cel]) expect(palavrasIgnoradas(a.banco)).toEqual(['paciente']);
    expect(foto(cel)).toEqual(foto(pc));
  });
});
