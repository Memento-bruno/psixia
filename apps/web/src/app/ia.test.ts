import { afterEach, describe, expect, it, vi } from 'vitest';
import { esquecerMotor, INSTRUCOES, motorIA, pedirIA, situacaoIA, textoDosRegistros } from './ia';
import { ehCelular } from './ia-local';

const criarMotor = vi.fn();
vi.mock('@mlc-ai/web-llm', () => ({ CreateMLCEngine: criarMotor }));

const global = globalThis as { LanguageModel?: unknown };
const semGPU = () => {
  Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true });
};
const comGPU = (f16: boolean) => {
  Object.defineProperty(navigator, 'gpu', {
    value: { requestAdapter: async () => ({ features: { has: () => f16 } }) },
    configurable: true,
  });
};
afterEach(() => {
  delete global.LanguageModel;
  semGPU();
  esquecerMotor();
  criarMotor.mockReset();
});

describe('IA do navegador (Chrome, Edge)', () => {
  it('sem a API do navegador nem placa de vídeo, fica indisponível e não tenta nada', async () => {
    semGPU();
    expect(await situacaoIA()).toBe('indisponivel');
    await expect(pedirIA('corrigir', 'texto')).rejects.toThrow(/não há IA/);
  });

  it('com a API do navegador, prefere ela à IA baixada', async () => {
    comGPU(true);
    global.LanguageModel = {
      availability: async () => 'available',
      create: async () => ({ prompt: async () => 'x', destroy() {} }),
    };
    expect((await motorIA())?.tipo).toBe('navegador');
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

  it('sem a API do navegador mas com placa de vídeo, usa o modelo baixado pelo Psixia', async () => {
    comGPU(true);
    const create = vi.fn(async () => ({ choices: [{ message: { content: '  limpo  ' } }] }));
    criarMotor.mockImplementation(
      async (_id: string, cfg: { initProgressCallback(r: { progress: number }): void }) => {
        cfg.initProgressCallback({ progress: 0.5 });
        return { chat: { completions: { create } }, resetChat: async () => {} };
      },
    );
    const motor = await motorIA();
    expect(motor).toMatchObject({ tipo: 'local', modelo: { id: 'gemma-2-2b-it-q4f16_1-MLC' } });
    expect(await situacaoIA()).toBe('baixar');
    const andamento: number[] = [];
    expect(await pedirIA('corrigir', 'texto errado', (f) => andamento.push(f))).toBe('limpo');
    expect(andamento).toEqual([0.5]);
    expect(criarMotor).toHaveBeenCalledWith('gemma-2-2b-it-q4f16_1-MLC', expect.anything());
    // Instrução e texto vão juntos, numa mensagem só, e o texto não é mexido.
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [{ role: 'user', content: `${INSTRUCOES.corrigir}\n\nTexto:\ntexto errado` }],
      }),
    );
  });

  it('placa sem números de 16 bits usa a versão de 32', async () => {
    comGPU(false);
    expect(await motorIA()).toMatchObject({ modelo: { id: 'gemma-2-2b-it-q4f32_1-MLC' } });
  });

  it('reconhece celular, iPhone e iPad', () => {
    const nav = (userAgent: string, maxTouchPoints = 0) =>
      ({ userAgent, maxTouchPoints }) as Navigator;
    expect(ehCelular(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)'))).toBe(true);
    expect(ehCelular(nav('Mozilla/5.0 (Linux; Android 16; SM-S948B) Mobile'))).toBe(true);
    expect(ehCelular(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5))).toBe(true);
    expect(ehCelular(nav('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/144.0'))).toBe(false);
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
