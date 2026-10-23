import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { bancoLegadoPadrao, escreverBancoLegado } from '@psieasy/legacy-fixtures';
import { hashArquivo, importarLegado } from '@psieasy/legacy-import';
import { describe, expect, it } from 'vitest';
import { listarPacientes } from './consultas';
import {
  estruturaDaVersao,
  type Formulario,
  idModelo,
  obterFormulario,
  salvarFormulario,
} from './formularios';
import {
  arquivarCampo,
  arquivarModelo,
  arquivarSecao,
  criarCampo,
  criarModelo,
  criarSecao,
  type DadosCampo,
  editarCampo,
  excluirCampo,
  listarModelos,
  moverCampo,
  moverSecao,
  obterModelo,
  renomearSecao,
} from './modelos';
import { criarPaciente } from './pacientes';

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

const campo = (d: Partial<DadosCampo> & Pick<DadosCampo, 'rotulo' | 'tipo'>): DadosCampo => ({
  ajuda: null,
  opcoes: {},
  alerta: null,
  sensivel: false,
  mostrarSe: null,
  ...d,
});

const rotulos = (f: Formulario) => f.secoes.flatMap((s) => s.campos.map((c) => c.rotulo));
const porChave = (f: Formulario, chave: string) => {
  const c = f.secoes.flatMap((s) => s.campos).find((x) => x.chave === chave);
  if (!c) throw new Error(chave);
  return c;
};

describe('editor dos formulários', () => {
  it('cria um formulário com todos os tipos de campo e guarda cada resposta no seu tipo', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const m = criarModelo(b, 'Triagem inventada');
    const geral = obterModelo(b, m)?.secoes[0]?.id as string;
    const ids = {
      curto: criarCampo(b, geral, campo({ rotulo: 'Encaminhado por', tipo: 'texto_curto' })),
      unica: criarCampo(
        b,
        geral,
        campo({
          rotulo: 'Modalidade',
          tipo: 'escolha_unica',
          opcoes: { escolhas: ['On', 'Pres'] },
        }),
      ),
      multipla: criarCampo(
        b,
        geral,
        campo({
          rotulo: 'Queixas',
          tipo: 'multipla_escolha',
          opcoes: { escolhas: ['Sono', 'Ansiedade', 'Luto'] },
        }),
      ),
      data: criarCampo(b, geral, campo({ rotulo: 'Início', tipo: 'data' })),
      numero: criarCampo(b, geral, campo({ rotulo: 'Horas de sono', tipo: 'numero' })),
      escala: criarCampo(
        b,
        geral,
        campo({ rotulo: 'Humor', tipo: 'escala', opcoes: { min: 0, max: 10 } }),
      ),
      meds: criarCampo(
        b,
        geral,
        campo({ rotulo: 'Remédios', tipo: 'lista_medicamentos', alerta: 'Rem.' }),
      ),
      detalhe: criarCampo(b, geral, campo({ rotulo: 'Faz atividade', tipo: 'sim_nao_detalhe' })),
      instrucao: criarCampo(b, geral, campo({ rotulo: 'Leia ao paciente', tipo: 'instrucao' })),
    };
    salvarFormulario(b, p, m, {
      [ids.curto]: { texto: 'Clínica inventada', sim: null },
      [ids.unica]: { texto: 'On', sim: null },
      [ids.multipla]: { texto: null, sim: null, lista: ['Sono', 'Luto'] },
      [ids.data]: { texto: null, sim: null, data: '2026-10-01' },
      [ids.numero]: { texto: null, sim: null, numero: 6.5 },
      [ids.escala]: { texto: null, sim: null, numero: 7 },
      [ids.meds]: {
        texto: null,
        sim: null,
        medicamentos: [
          { nome: 'Remédio inventado', dose: '10 mg', horario: 'noite' },
          { nome: ' ', dose: '', horario: '' },
        ],
      },
      [ids.detalhe]: { texto: 'Caminhada', sim: true },
      [ids.instrucao]: { texto: 'não grava', sim: null },
    });
    const f = obterFormulario(b, p, m);
    expect(f.nome).toBe('Triagem inventada');
    expect(f.valores[ids.multipla]?.lista).toEqual(['Sono', 'Luto']);
    expect(f.valores[ids.data]?.data).toBe('2026-10-01');
    expect(f.valores[ids.numero]?.numero).toBe(6.5);
    expect(f.valores[ids.escala]?.numero).toBe(7);
    expect(f.valores[ids.meds]?.medicamentos).toEqual([
      { nome: 'Remédio inventado', dose: '10 mg', horario: 'noite' },
    ]);
    expect(f.valores[ids.detalhe]).toMatchObject({ sim: true, texto: 'Caminhada' });
    expect(f.valores[ids.instrucao]).toBeUndefined();
    // Alerta de um campo novo: preenchido aparece na lista com o texto curto escolhido.
    expect(listarPacientes(b)[0]?.alertas.map((a) => a.curto)).toEqual(['Rem.']);
    const segunda = criarSecao(b, m, 'Segunda parte');
    criarCampo(b, segunda, campo({ rotulo: 'Fim', tipo: 'texto_longo' }));
    expect(obterFormulario(b, p, m).secoes.map((x) => x.titulo)).toEqual([
      'Geral',
      'Segunda parte',
    ]);
    expect(listarModelos(b).map((x) => x.nome)).toEqual([
      'Anamnese (padrão PsiEasy)',
      'Histórico médico e psicológico (padrão PsiEasy)',
      'Triagem inventada',
    ]);
  });

  it('recusa opções inválidas e condição que não é sim/não', () => {
    const b = novo();
    const m = criarModelo(b, 'X');
    const s = obterModelo(b, m)?.secoes[0]?.id as string;
    expect(() =>
      criarCampo(b, s, campo({ rotulo: 'A', tipo: 'escolha_unica', opcoes: { escolhas: ['só'] } })),
    ).toThrow(/duas opções/);
    expect(() => criarCampo(b, s, campo({ rotulo: ' ', tipo: 'texto_curto' }))).toThrow();
    const texto = criarCampo(b, s, campo({ rotulo: 'Texto', tipo: 'texto_curto' }));
    expect(() =>
      criarCampo(b, s, campo({ rotulo: 'Dep', tipo: 'texto_longo', mostrarSe: texto })),
    ).toThrow(/sim ou não/);
  });

  it('arquiva: o campo sai do formulário, a resposta fica, e restaurar traz de volta', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const h = obterFormulario(b, p, 'historico');
    const sintomas = porChave(h, 'sintomas').id;
    salvarFormulario(b, p, 'historico', { [sintomas]: { texto: 'Inventado', sim: null } });
    arquivarCampo(b, sintomas, true);
    const depois = obterFormulario(b, p, 'historico');
    expect(rotulos(depois)).not.toContain('Sintomas');
    expect(depois.arquivados.map((c) => c.rotulo)).toEqual(['Sintomas']);
    expect(depois.valores[sintomas]?.texto).toBe('Inventado');
    // Perguntas do app antigo nunca são excluídas de vez (a importação precisa delas).
    expect(() => excluirCampo(b, sintomas)).toThrow(/arquivadas/);
    arquivarCampo(b, sintomas, false);
    expect(rotulos(obterFormulario(b, p, 'historico'))).toContain('Sintomas');

    // Seção arquivada leva os campos junto.
    const secao = obterModelo(b, h.modeloId)?.secoes[1]?.id as string;
    arquivarSecao(b, secao, true);
    expect(obterFormulario(b, p, 'historico').secoes.map((s) => s.titulo)).toEqual([
      'Histórico Médico',
    ]);
    // Os padrão não se arquivam; os criados, sim.
    expect(() => arquivarModelo(b, h.modeloId, true)).toThrow();
    const outro = criarModelo(b, 'Outro');
    arquivarModelo(b, outro, true);
    expect(listarModelos(b).find((x) => x.id === outro)?.arquivado).toBe(true);
  });

  it('exclui de vez só pergunta nova sem resposta, e solta quem dependia dela', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const m = criarModelo(b, 'X');
    const s = obterModelo(b, m)?.secoes[0]?.id as string;
    const sn = criarCampo(b, s, campo({ rotulo: 'Usa?', tipo: 'sim_nao' }));
    const dep = criarCampo(b, s, campo({ rotulo: 'O quê?', tipo: 'texto_longo', mostrarSe: sn }));
    expect(() => editarCampo(b, sn, campo({ rotulo: 'Usa?', tipo: 'texto_curto' }))).toThrow(
      /sim ou não/,
    );
    excluirCampo(b, sn);
    expect(obterFormulario(b, p, m).secoes[0]?.campos.map((c) => [c.id, c.mostrarSe])).toEqual([
      [dep, null],
    ]);
    salvarFormulario(b, p, m, { [dep]: { texto: 'algo', sim: null } });
    expect(() => excluirCampo(b, dep)).toThrow(/respostas/);
    // Com resposta, o tipo só muda para um parecido.
    editarCampo(b, dep, campo({ rotulo: 'O quê?', tipo: 'texto_curto' }));
    expect(() => editarCampo(b, dep, campo({ rotulo: 'O quê?', tipo: 'numero' }))).toThrow();
  });

  it('move campos e seções, inclusive para outra seção', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const m = idModelo(b, 'historico');
    const ed = obterModelo(b, m);
    const [medico, psico] = ed?.secoes ?? [];
    const sintomas = medico?.campos.find((c) => c.chave === 'sintomas')?.id as string;
    const primeiro = medico?.campos[0]?.id as string;
    moverCampo(b, sintomas, medico?.id as string, primeiro);
    expect(obterFormulario(b, p, 'historico').secoes[0]?.campos[0]?.rotulo).toBe('Sintomas');
    moverCampo(b, sintomas, psico?.id as string, null);
    expect(obterFormulario(b, p, 'historico').secoes[1]?.campos.at(-1)?.rotulo).toBe('Sintomas');
    moverSecao(b, psico?.id as string, medico?.id as string);
    renomearSecao(b, psico?.id as string, 'Psicológico');
    expect(obterFormulario(b, p, 'historico').secoes.map((s) => s.titulo)).toEqual([
      'Psicológico',
      'Histórico Médico',
    ]);
  });

  it('dois itens com a mesma ordem (dois aparelhos offline): mover entre eles renumera', () => {
    const b = novo();
    const m = criarModelo(b, 'X');
    const s = obterModelo(b, m)?.secoes[0]?.id as string;
    const a = criarCampo(b, s, campo({ rotulo: 'A', tipo: 'texto_curto' }));
    const c2 = criarCampo(b, s, campo({ rotulo: 'B', tipo: 'texto_curto' }));
    const c3 = criarCampo(b, s, campo({ rotulo: 'C', tipo: 'texto_curto' }));
    b.run(
      'UPDATE campos_formulario SET ordem = (SELECT ordem FROM campos_formulario WHERE id = ?) WHERE id = ?',
      [a, c2],
    );
    moverCampo(b, c3, s, c2);
    const ordem = obterModelo(b, m)?.secoes[0]?.campos.map((c) => c.rotulo);
    expect(ordem?.indexOf('C')).toBe((ordem?.indexOf('B') ?? 0) - 1);
    expect(new Set(obterModelo(b, m)?.secoes[0]?.campos.map((c) => c.id)).size).toBe(3);
  });

  it('versões: mudar depois de responder congela a versão; antes, não cria versão', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const m = idModelo(b, 'anamnese');
    const s = obterModelo(b, m)?.secoes[0]?.id as string;
    // Sem respostas: muda sem criar versão.
    renomearSecao(b, s, 'Plano');
    expect(obterModelo(b, m)?.versao).toBe(1);
    const plano = porChave(obterFormulario(b, p, 'anamnese'), 'plano_terapia').id;
    salvarFormulario(b, p, 'anamnese', { [plano]: { texto: 'Inventado', sim: null } });
    renomearSecao(b, s, 'Plano terapêutico');
    criarCampo(b, s, campo({ rotulo: 'Pergunta nova', tipo: 'texto_curto' }));
    // Duas mudanças seguidas: uma versão nova só.
    expect(obterModelo(b, m)?.versao).toBe(2);
    const v1 = estruturaDaVersao(b, m, 1);
    expect(v1.secoes[0]?.titulo).toBe('Plano');
    expect(v1.secoes[0]?.campos.map((c) => c.rotulo)).toEqual(['Plano para as sessões de terapia']);
    expect(estruturaDaVersao(b, m, 2).secoes[0]?.titulo).toBe('Plano terapêutico');
    // Salvar de novo passa a resposta para a versão atual.
    salvarFormulario(b, p, 'anamnese', { [plano]: { texto: 'Inventado 2', sim: null } });
    expect(b.all('SELECT versao_modelo FROM respostas_formulario')).toEqual([{ versao_modelo: 2 }]);
  });

  it('com o banco antigo importado: mudar o padrão não impede importar de novo', () => {
    const legado = abrirBancoNode();
    escreverBancoLegado(legado, bancoLegadoPadrao('v1.0.6.0', 10), 'v1.0.6.0');
    const b = novo();
    importarLegado(legado, b, { arquivoHash: hashArquivo(new Uint8Array([3])) });
    const m = idModelo(b, 'historico');
    const campos = obterModelo(b, m)?.secoes.flatMap((s) => s.campos) ?? [];
    for (const c of campos.slice(0, 3)) arquivarCampo(b, c.id, true);
    expect(obterModelo(b, m)?.versao).toBe(2);
    const r = importarLegado(legado, b, {
      arquivoHash: hashArquivo(new Uint8Array([4])),
      refazer: true,
    });
    expect(r.situacao).not.toBe('ja_importado');
    // As respostas do campo arquivado continuam ligadas a ele.
    expect(
      b.all('SELECT 1 FROM valores_resposta WHERE campo_id = ?', [campos[0]?.id as string]).length,
    ).toBeGreaterThan(0);
  });
});
