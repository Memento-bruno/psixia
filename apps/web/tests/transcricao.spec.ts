// Transcrição da sessão (pedido do Bruno, 02/11): com o reconhecimento de voz do navegador, só no
// aparelho. Aqui o reconhecimento e o microfone são de mentira: o teste confere o aviso ao
// paciente, o modo "só no aparelho", o texto que entra, "Pôr na evolução" e que fica gravado.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = globalThis as unknown as Record<string, unknown>;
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
  // Sessão presencial: começa pelo microfone; dá para trocar para o som da chamada.
  await expect(aviso.getByRole('radio', { name: 'Só o microfone' })).toBeChecked();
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
  // Na próxima sessão volta a pedir o aviso.
  await nova.getByRole('button', { name: 'Transcrever a sessão' }).click();
  await expect(nova.getByRole('alertdialog', { name: 'Avise o paciente' })).toBeVisible();
});

test('Configurações › Transcrição: escolher só o paciente', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-chromium', 'Um aparelho basta.');
  await usarExemplo(page);
  await page.goto(`${page.url().replace(/#.*/, '')}#/configuracoes/transcricao`);
  await page.getByRole('radio', { name: 'Só o paciente' }).click();
  await expect(page.getByText('Salvo. Vale para todos os seus aparelhos.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Só o paciente' })).toBeChecked({ timeout: 20_000 });
});

test('sessão por vídeo no computador: ouve o som da chamada junto com o microfone', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Só o computador ouve a chamada.');
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: /Juliana Castro/ })
    .click();
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await nova.getByRole('button', { name: 'Transcrever a sessão' }).click();
  const aviso = nova.getByRole('alertdialog', { name: 'Avise o paciente' });
  await aviso.getByRole('radio', { name: 'Chamada no computador' }).click();
  await expect(aviso).toContainText('As duas vozes: a sua pelo microfone e a do paciente');
  await aviso.getByRole('button', { name: 'Já avisei, começar' }).click();
  await expect(nova.getByText('Transcrevendo direto na evolução…')).toBeVisible();
  const r = await page.evaluate(() => {
    const w = globalThis as unknown as {
      __telas: number;
      __reconhecedores: { trilha?: MediaStreamTrack }[];
    };
    const t = w.__reconhecedores[0]?.trilha;
    return { telas: w.__telas, tipo: t?.kind, estado: t?.readyState };
  });
  expect(r).toEqual({ telas: 1, tipo: 'audio', estado: 'live' });
});
