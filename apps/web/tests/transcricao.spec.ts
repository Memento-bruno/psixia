// Transcrição da sessão (pedido do Bruno, 02/11): com o reconhecimento de voz do navegador, só no
// aparelho. Aqui o reconhecimento e o microfone são de mentira: o teste confere o aviso ao
// paciente, o modo "só no aparelho", o texto que entra, "Pôr na evolução" e que fica gravado.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = globalThis as unknown as Record<string, unknown>;
    // Sem placa de vídeo: o motor é o reconhecimento do navegador (o Whisper tem teste próprio).
    Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true });
    const criados: Record<string, unknown>[] = [];
    w.__reconhecedores = criados;
    w.SpeechRecognition = Object.assign(
      class {
        processLocally = false;
        lang = '';
        onresult: ((e: unknown) => void) | null = null;
        onerror = null;
        onend = null;
        constructor() {
          criados.push(this as unknown as Record<string, unknown>);
        }
        trilha: MediaStreamTrack | undefined;
        start(t?: MediaStreamTrack) {
          this.trilha = t;
        }
        stop() {}
        abort() {}
      },
      { available: async () => 'available', install: async () => true },
    );
    // Microfone de mentira: um som gerado, sem pedir permissão.
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const destino = ctx.createMediaStreamDestination();
      ctx.createOscillator().connect(destino);
      return destino.stream;
    };
    w.__telas = 0;
    navigator.mediaDevices.getDisplayMedia = async () => {
      w.__telas = (w.__telas as number) + 1;
      const ctx = new AudioContext();
      const destino = ctx.createMediaStreamDestination();
      ctx.createOscillator().connect(destino);
      const tela = document.createElement('canvas').captureStream();
      return new MediaStream([...tela.getVideoTracks(), ...destino.stream.getAudioTracks()]);
    };
    w.__falar = (texto: string) => {
      const r = criados.at(-1) as { onresult: (e: unknown) => void };
      r.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: texto } }] });
    };
  });
});

test('transcrever: pede o aviso ao paciente, ouve só no aparelho e grava com a sessão', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Um aparelho basta.');
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: /Juliana Castro/ })
    .click();
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await nova.getByRole('button', { name: 'Transcrever a sessão' }).click();
  const aviso = nova.getByRole('alertdialog', { name: 'Avise o paciente' });
  await expect(aviso).toContainText('Vou transcrever a nossa sessão');
  // Sem placa de vídeo o motor é o do navegador, que só ouve o microfone: não há escolha do som.
  await expect(aviso.getByRole('radio', { name: 'Chamada no computador' })).toHaveCount(0);
  await aviso.getByRole('button', { name: 'Já avisei, começar' }).click();
  await expect(nova.getByText('Transcrevendo direto na evolução…')).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (globalThis as unknown as { __reconhecedores: { processLocally: boolean; lang: string }[] })
          .__reconhecedores[0],
    ),
  ).toMatchObject({ processLocally: true, lang: 'pt-BR' });
  await page.evaluate(() =>
    (globalThis as unknown as { __falar: (t: string) => void }).__falar('essa semana dormi melhor'),
  );
  // O que foi dito entra direto na evolução, depois do que a psicóloga já tinha escrito.
  await expect(nova.getByLabel('Evolução')).toHaveValue('Essa semana dormi melhor.');
  await nova.getByRole('button', { name: 'Parar a transcrição' }).click();
  await nova.getByLabel('Evolução').fill('Minha anotação.');
  await nova.getByRole('button', { name: 'Transcrever a sessão' }).click();
  await expect(nova.getByRole('alertdialog')).toHaveCount(0);
  await page.evaluate(() =>
    (globalThis as unknown as { __falar: (t: string) => void }).__falar('falou da mãe'),
  );
  await expect(nova.getByLabel('Evolução')).toHaveValue('Minha anotação.\n\nFalou da mãe.');
  await nova.getByRole('button', { name: 'Parar a transcrição' }).click();
  await nova.getByRole('radio', { name: 'Presente' }).click();
  await nova.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect(nova.getByText('Sessão registrada.')).toBeVisible();
  // Na próxima sessão volta a pedir o aviso; o passo a passo já vem fechado.
  await nova.getByRole('button', { name: 'Transcrever a sessão' }).click();
  await expect(nova.getByRole('alertdialog', { name: 'Avise o paciente' })).toBeVisible();
  await expect(nova.getByText(/Deixe o aparelho perto/)).toBeHidden();
});

test('Configurações › Transcrição: escolher só o paciente', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-chromium', 'Um aparelho basta.');
  await usarExemplo(page);
  await page.goto(`${page.url().replace(/#.*/, '')}#/configuracoes/transcricao`);
  await page.getByRole('radio', { name: 'Só o paciente' }).click();
  await expect(page.getByText('Salvo. Vale para todos os seus aparelhos.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Passo a passo' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Só o paciente' })).toBeChecked({ timeout: 20_000 });
});

test('Whisper (computador com placa de vídeo): som da chamada e microfone, texto direto na evolução', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Só o computador ouve a chamada.');
  await page.addInitScript(() => {
    const w = globalThis as unknown as Record<string, unknown>;
    Object.defineProperty(Navigator.prototype, 'gpu', {
      get: () => ({ requestAdapter: async () => ({ features: new Set(['shader-f16']) }) }),
      configurable: true,
    });
    // Som de verdade (um tom): a barrinha e o corte dos trechos precisam de volume.
    const tom = async () => {
      const ctx = new AudioContext();
      await ctx.resume();
      const destino = ctx.createMediaStreamDestination();
      const o = ctx.createOscillator();
      o.connect(destino);
      o.start();
      return destino.stream;
    };
    navigator.mediaDevices.getUserMedia = tom;
    navigator.mediaDevices.getDisplayMedia = async (opcoes) => {
      w.__telas = (w.__telas as number) + 1;
      w.__opcoesTela = opcoes;
      return tom();
    };
    // O worker do Whisper de mentira; o do banco continua o de verdade.
    const pedidos: unknown[] = [];
    w.__pedidosWhisper = pedidos;
    const Original = Worker;
    class WorkerComWhisperFalso {
      onmessage: ((e: { data: unknown }) => void) | null = null;
      onerror = null;
      constructor(url: string | URL, opcoes?: WorkerOptions) {
        // biome-ignore lint/correctness/noConstructorReturn: só o worker do Whisper é de mentira.
        if (!String(url).includes('whisper')) return new Original(url, opcoes) as never;
      }
      postMessage(m: { tipo: string; id?: number; audio?: Float32Array }) {
        pedidos.push({ tipo: m.tipo, segundos: m.audio ? m.audio.length / 16000 : undefined });
        const r = (data: unknown) => setTimeout(() => this.onmessage?.({ data }), 10);
        if (m.tipo === 'carregar') {
          r({ tipo: 'baixando', fracao: 0.5 });
          r({ tipo: 'pronto' });
        } else r({ tipo: 'texto', id: m.id, texto: ' a semana foi difícil no trabalho' });
      }
      terminate() {}
    }
    w.Worker = WorkerComWhisperFalso;
  });
  page.on('pageerror', (e) => console.log('ERRO', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: /Juliana Castro/ })
    .click();
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await nova.getByLabel('Evolução').fill('Minha anotação.');
  await nova.getByRole('button', { name: 'Transcrever a sessão' }).click();
  const aviso = nova.getByRole('alertdialog', { name: 'Avise o paciente' });
  await expect(aviso).toContainText('baixa o Whisper');
  // No computador já vem marcado "Chamada no computador", mesmo sem "Sessão online".
  await expect(aviso.getByRole('radio', { name: 'Chamada no computador' })).toBeChecked();
  // Mini tutorial: na primeira vez vem aberto, com os passos da chamada.
  await expect(aviso.getByText(/Clique na imagem da sua tela/)).toBeVisible();
  await expect(aviso).toContainText('As duas vozes: a sua pelo microfone e a do paciente');
  await aviso.getByRole('button', { name: 'Já avisei, começar' }).click();
  await expect(nova.getByText('Transcrevendo direto na evolução…')).toBeVisible();
  await page.waitForTimeout(1500);
  await nova.getByRole('button', { name: 'Parar a transcrição' }).click();
  await expect(nova.getByLabel('Evolução')).toHaveValue(
    'Minha anotação.\n\nA semana foi difícil no trabalho.',
  );
  const r = await page.evaluate(() => {
    const w = globalThis as unknown as {
      __telas: number;
      __opcoesTela: Record<string, unknown>;
      __pedidosWhisper: { tipo: string; segundos?: number }[];
    };
    return { telas: w.__telas, opcoes: w.__opcoesTela, pedidos: w.__pedidosWhisper };
  });
  expect(r.telas).toBe(1);
  // A tela inteira já vem pré-escolhida, com o som do computador.
  expect(r.opcoes).toMatchObject({
    video: { displaySurface: 'monitor' },
    systemAudio: 'include',
  });
  expect(r.pedidos[0]?.tipo).toBe('carregar');
  expect(r.pedidos[1]?.tipo).toBe('transcrever');
  expect(r.pedidos[1]?.segundos).toBeGreaterThan(0.6);
  // Já baixado: na próxima vez não fala mais do tamanho.
  expect(await page.evaluate(() => localStorage.getItem('psixia-whisper'))).toMatch(
    /^[0-9a-f]{40}$/,
  );
});
