// Dois aparelhos mudando o mesmo formulário sem internet: depois de sincronizar, ficam iguais e
// nenhuma resposta se perde.
import { prontoCaixa } from '@psieasy/crypto/caixa';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aparelhoVazio,
  entrar,
  foto,
  novaNuvem,
  sincronizarTodos,
} from '../../../../packages/sync/tests/apoio';
import { idModelo, obterFormulario, salvarFormulario } from './formularios';
import { arquivarCampo, criarCampo, moverCampo, obterModelo, renomearSecao } from './modelos';
import { criarPaciente } from './pacientes';

beforeAll(prontoCaixa);

const PACIENTE = {
  nome: 'Paciente Inventado',
  nascimento: null,
  sexo: null,
  escolaridade: null,
  formacao: null,
  profissao: null,
  nacionalidade: null,
  naturalidade: null,
  cpf: null,
  email: null,
  celular: null,
  valor_sessao_centavos: null,
  status: 'ativo' as const,
  contato_nome: null,
  contato_telefone: null,
};

describe('formulários em dois aparelhos', () => {
  it('editados offline nos dois, convergem com as versões e as respostas', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    const p = criarPaciente(pc.banco, PACIENTE);
    const m = idModelo(pc.banco, 'historico');
    const sintomas = obterFormulario(pc.banco, p, 'historico')
      .secoes.flatMap((s) => s.campos)
      .find((c) => c.chave === 'sintomas')?.id as string;
    salvarFormulario(pc.banco, p, 'historico', { [sintomas]: { texto: 'Inventado', sim: null } });
    await pc.sync.criarConsultorio('senha de teste 123', 'PC');
    const cel = await entrar('Celular', nuvem, 'senha de teste 123');

    // Sem internet: o PC arquiva e cria; o celular move e renomeia.
    const [medico, psico] = obterModelo(pc.banco, m)?.secoes ?? [];
    arquivarCampo(pc.banco, sintomas, true);
    criarCampo(pc.banco, medico?.id as string, {
      rotulo: 'Pergunta nova do PC',
      ajuda: null,
      tipo: 'texto_curto',
      opcoes: {},
      alerta: null,
      sensivel: false,
      mostrarSe: null,
    });
    cel.relogio.ms += 1000;
    moverCampo(cel.banco, sintomas, psico?.id as string, null);
    renomearSecao(cel.banco, psico?.id as string, 'Psicológico (celular)');

    await sincronizarTodos([pc, cel]);
    expect(foto(cel)).toEqual(foto(pc));
    for (const a of [pc, cel]) {
      const f = obterFormulario(a.banco, p, 'historico');
      expect(f.secoes.map((s) => s.titulo)).toEqual(['Histórico Médico', 'Psicológico (celular)']);
      expect(f.secoes[0]?.campos.at(-1)?.rotulo).toBe('Pergunta nova do PC');
      expect(f.arquivados.map((c) => c.rotulo)).toEqual(['Sintomas']);
      expect(f.valores[sintomas]?.texto).toBe('Inventado');
      // Os dois abriram a versão 2 e guardaram a mesma foto da versão 1: uma linha só.
      expect(a.banco.all('SELECT versao FROM versoes_formulario')).toEqual([{ versao: 1 }]);
      expect(obterModelo(a.banco, m)?.versao).toBe(2);
    }
  });
});
