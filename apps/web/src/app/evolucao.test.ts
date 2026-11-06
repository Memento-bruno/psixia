import { describe, expect, it } from 'vitest';
import {
  entradaEvolucao,
  instrucaoEvolucao,
  lerRespostaIA,
  MODELOS_EVOLUCAO,
  modeloEscolhido,
  montarEvolucao,
  partesDoCampo,
} from './evolucao';

const cfp = MODELOS_EVOLUCAO.cfp;

describe('evolução estruturada', () => {
  it('a instrução pede cada parte do modelo e proíbe inventar', () => {
    const i = instrucaoEvolucao(MODELOS_EVOLUCAO.soap);
    for (const s of ['## Subjetivo', '## Objetivo', '## Avaliação', '## Plano'])
      expect(i).toContain(s);
    expect(i).toMatch(/nunca invente/);
  });

  it('lê a resposta da IA com "##", com negrito ou com dois-pontos', () => {
    const r = lerRespostaIA(
      '## Demanda e objetivo da sessão\nAnsiedade no trabalho.\n\n**Procedimentos e técnicas:** Psicoeducação.\nObservações: Não registrado.\n## Encaminhamentos\n- Registro de pensamentos.',
      cfp,
    );
    expect(r).toEqual([
      'Ansiedade no trabalho.',
      'Psicoeducação.',
      '',
      '- Registro de pensamentos.',
    ]);
  });

  it('sem títulos reconhecidos, tudo vai para a primeira parte', () => {
    expect(lerRespostaIA('texto solto', MODELOS_EVOLUCAO.dap)).toEqual(['texto solto', '', '']);
  });

  it('monta o texto do campo e lê de volta as mesmas partes', () => {
    const partes = ['Relata cansaço.', '', 'Parece mais calma.', 'Retomar na próxima.'];
    const texto = montarEvolucao(MODELOS_EVOLUCAO.soap, partes);
    expect(texto).toBe(
      'Subjetivo:\nRelata cansaço.\n\nAvaliação:\nParece mais calma.\n\nPlano:\nRetomar na próxima.',
    );
    expect(partesDoCampo(texto, MODELOS_EVOLUCAO.soap)).toEqual(partes);
    expect(partesDoCampo('anotação comum', MODELOS_EVOLUCAO.soap)).toBeNull();
  });

  it('o modelo próprio vem das Configurações; sem partes, cai na Evolução CFP', () => {
    const prefs = {
      padrao: 'proprio' as const,
      proprio: { nome: 'Meu', secoes: ['Tema', 'Foco'] },
    };
    expect(modeloEscolhido('proprio', prefs).secoes.map((s) => s.titulo)).toEqual(['Tema', 'Foco']);
    expect(modeloEscolhido('proprio', { padrao: 'cfp', proprio: null }).nome).toBe('Evolução CFP');
  });

  it('a entrada junta objetivo, anotações e observações', () => {
    expect(entradaEvolucao({ anotacoes: ' notas ', objetivo: 'foco', observacoes: '' })).toBe(
      'Objetivo anotado: foco\n\nAnotações e transcrição da sessão:\nnotas',
    );
  });
});
