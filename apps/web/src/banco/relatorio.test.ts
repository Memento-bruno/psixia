import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { describe, expect, it } from 'vitest';
import { relatorio } from '../documentos/textos';
import { type Formulario, obterFormulario, salvarFormulario } from './formularios';
import { arquivarCampo, editarCampo, moverCampo, obterModelo } from './modelos';
import { criarPaciente } from './pacientes';
import { conteudoRelatorio } from './relatorio';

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

const id = (f: Formulario, chave: string) =>
  f.secoes.flatMap((s) => s.campos).find((c) => c.chave === chave)?.id as string;

describe('relatório do formulário', () => {
  it('sai na ordem do formulário, sem as vazias e sem os sensíveis, salvo se pedir', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const h = obterFormulario(b, p, 'historico');
    salvarFormulario(b, p, 'historico', {
      [id(h, 'toma_medicacao')]: { texto: null, sim: true },
      [id(h, 'sintomas')]: { texto: 'Linha 1\nLinha 2', sim: null },
      [id(h, 'comportamentos_risco')]: { texto: 'Inventado sensível', sim: null },
      // "Quais substâncias" só aparece com "Faz uso" = sim; vazio, não entra.
    });
    const r = conteudoRelatorio(b, p, 'historico', {
      soRespondidas: true,
      incluirSensiveis: false,
    });
    expect(r.secoes.map((s) => s.itens.map((i) => i.pergunta))).toEqual([
      ['Toma medicação', 'Sintomas'],
    ]);
    expect(r.secoes[0]?.itens[1]?.resposta).toBe('Linha 1\nLinha 2');
    expect(r.sensiveisOmitidos).toBe(1);
    const tudo = conteudoRelatorio(b, p, 'historico', {
      soRespondidas: false,
      incluirSensiveis: true,
    });
    expect(tudo.secoes.flatMap((s) => s.itens).map((i) => i.pergunta)).toContain(
      'Comportamentos de risco/autolesivos',
    );
    expect(tudo.secoes.flatMap((s) => s.itens).map((i) => i.pergunta)).not.toContain(
      'Quais substâncias psicoativas',
    );
    const dados = relatorio(
      { nome: 'Joana', crp: '06/1', cpf: null, cidade: null, uf: null },
      r,
      '2026-10-23',
    );
    expect(dados.titulo).toBe('Histórico médico e psicológico');
  });

  it('resposta antiga sai como foi preenchida, mesmo depois de o formulário mudar', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const h = obterFormulario(b, p, 'historico');
    const sintomas = id(h, 'sintomas');
    const medicamentos = id(h, 'medicamentos');
    salvarFormulario(b, p, 'historico', {
      [sintomas]: { texto: 'A', sim: null },
      [medicamentos]: { texto: 'B', sim: null },
    });
    // Depois de preenchido: renomeia, move para o topo e arquiva outro.
    const secao = obterModelo(b, h.modeloId)?.secoes[0];
    editarCampo(b, sintomas, {
      rotulo: 'Sintomas atuais',
      ajuda: null,
      tipo: 'texto_longo',
      opcoes: {},
      alerta: null,
      sensivel: false,
      mostrarSe: null,
    });
    moverCampo(b, sintomas, secao?.id as string, secao?.campos[0]?.id ?? null);
    arquivarCampo(b, medicamentos, true);
    const opcoes = { soRespondidas: true, incluirSensiveis: false };
    const antigo = conteudoRelatorio(b, p, 'historico', opcoes);
    expect(antigo.versao).toBe(1);
    expect(antigo.secoes[0]?.itens.map((i) => i.pergunta)).toEqual(['Medicamentos', 'Sintomas']);
    // Salvo de novo, passa a sair com o formulário de agora (o arquivado fica de fora).
    salvarFormulario(b, p, 'historico', {});
    const novoRel = conteudoRelatorio(b, p, 'historico', opcoes);
    expect(novoRel.versao).toBe(2);
    expect(novoRel.secoes[0]?.itens.map((i) => i.pergunta)).toEqual(['Sintomas atuais']);
  });
});
