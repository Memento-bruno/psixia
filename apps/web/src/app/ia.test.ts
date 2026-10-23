import { afterEach, describe, expect, it, vi } from 'vitest';
import { INSTRUCOES, pedirIA, situacaoIA, textoDosRegistros } from './ia';

const global = globalThis as { LanguageModel?: unknown };
afterEach(() => {
  delete global.LanguageModel;
});

describe('IA do Chrome', () => {
  it('sem a API do Chrome, fica indisponível e não tenta nada', async () => {
    expect(await situacaoIA()).toBe('indisponivel');
    await expect(pedirIA('corrigir', 'texto')).rejects.toThrow(/não está disponível/);
  });

  it('pede em português, com a instrução da tarefa, e fecha a sessão do modelo', async () => {
    const destroy = vi.fn();
    const create = vi.fn(async () => ({ prompt: async (t: string) => `  ok: ${t}  `, destroy }));
    global.LanguageModel = { availability: async () => 'available', create };
    expect(await situacaoIA()).toBe('pronta');
    expect(await pedirIA('organizar', 'anotações')).toBe('ok: anotações');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedInputs: [{ type: 'text', languages: ['pt'] }],
        initialPrompts: [{ role: 'system', content: INSTRUCOES.organizar }],
      }),
    );
    expect(destroy).toHaveBeenCalled();
  });

  it('sem português declarado, usa o modelo assim mesmo; baixável vira "baixar"', async () => {
    global.LanguageModel = {
      availability: async (o?: { expectedInputs?: unknown }) =>
        o?.expectedInputs ? 'unavailable' : 'downloadable',
      create: async () => ({ prompt: async () => 'x', destroy() {} }),
    };
    expect(await situacaoIA()).toBe('baixar');
  });

  it('as instruções proíbem inventar', () => {
    for (const t of Object.values(INSTRUCOES)) expect(t).toMatch(/nunca invente/);
  });

  it('junta os registros mais recentes em ordem de data, sem os vazios', () => {
    expect(
      textoDosRegistros([
        { data: '2026-10-20', evolucao: 'C' },
        { data: '2026-10-13', evolucao: ' ' },
        { data: '2026-10-06', evolucao: 'A' },
      ]),
    ).toBe('Sessão de 06/10/2026:\nA\n\nSessão de 20/10/2026:\nC');
  });
});
