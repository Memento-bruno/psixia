import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { bancoLegadoPadrao, escreverBancoLegado } from '@psieasy/legacy-fixtures';
import { hashArquivo, importarLegado } from '@psieasy/legacy-import';
import { describe, expect, it } from 'vitest';
import { listarPacientes } from './consultas';
import { obterFormulario, planoTerapeutico, salvarFormulario } from './formularios';
import { criarPaciente, obterPaciente } from './pacientes';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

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

const campo = (f: ReturnType<typeof obterFormulario>, chave: string) => {
  const c = f.secoes.flatMap((s) => s.campos).find((x) => x.chave === chave);
  if (!c) throw new Error(`sem o campo ${chave}`);
  return c;
};

describe('anamnese e histórico', () => {
  it('num banco novo, cria o formulário padrão com as perguntas do app antigo', () => {
    const b = novo();
    const id = criarPaciente(b, PACIENTE);
    const anamnese = obterFormulario(b, id, 'anamnese');
    expect(anamnese.secoes.map((s) => s.titulo)).toEqual([
      'Plano Terapêutico',
      'História de Vida',
      'Avaliação Clínica',
    ]);
    expect(anamnese.valores).toEqual({});
    const historico = obterFormulario(b, id, 'historico');
    expect(campo(historico, 'toma_medicacao').alerta).toBe('💊');
    // Abrir de novo não duplica o modelo.
    obterFormulario(b, id, 'anamnese');
    expect(b.all("SELECT 1 FROM modelos_formulario WHERE tipo = 'anamnese'")).toHaveLength(1);
  });

  it('salva, edita e apaga respostas; o plano e o alerta aparecem na ficha e na lista', () => {
    const b = novo();
    const id = criarPaciente(b, PACIENTE);
    const a = obterFormulario(b, id, 'anamnese');
    const plano = campo(a, 'plano_terapia').id;
    const mora = campo(a, 'mora_com_quem').id;
    salvarFormulario(b, id, 'anamnese', {
      [plano]: { texto: ' Plano inventado. ', sim: null },
      [mora]: { texto: 'Sozinha', sim: null },
    });
    expect(planoTerapeutico(b, id)).toBe('Plano inventado.');
    expect(obterPaciente(b, id)?.planoTerapeutico).toBe('Plano inventado.');

    salvarFormulario(b, id, 'anamnese', { [mora]: { texto: '', sim: null } });
    const depois = obterFormulario(b, id, 'anamnese');
    expect(depois.valores[mora]?.texto).toBeNull();
    expect(depois.valores[plano]?.texto).toBe('Plano inventado.');
    expect(b.all('SELECT 1 FROM respostas_formulario')).toHaveLength(1);

    const h = obterFormulario(b, id, 'historico');
    salvarFormulario(b, id, 'historico', {
      [campo(h, 'toma_medicacao').id]: { texto: null, sim: true },
    });
    expect(listarPacientes(b)[0]?.alertas.some((a) => a.curto === 'Med.')).toBe(true);
  });

  it('abre a anamnese e o histórico importados do app antigo INVENTADO', () => {
    const legado = abrirBancoNode();
    escreverBancoLegado(legado, bancoLegadoPadrao('v1.0.6.0', 10), 'v1.0.6.0');
    const b = novo();
    importarLegado(legado, b, { arquivoHash: hashArquivo(new Uint8Array([2])) });
    const comResposta = listarPacientes(b)
      .map((p) => obterFormulario(b, p.id, 'historico'))
      .find((f) => Object.keys(f.valores).length > 0);
    expect(comResposta).toBeDefined();
    // O modelo da importação é reaproveitado.
    expect(b.all("SELECT 1 FROM modelos_formulario WHERE tipo = 'historico'")).toHaveLength(1);
  });
});
