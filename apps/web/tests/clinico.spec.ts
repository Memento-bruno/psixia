// Clínico com IA no aparelho (06/11): evolução estruturada, "Antes da sessão", metas com nota por
// sessão e gráfico, aliança, pacote para supervisão e horas de supervisão. A IA é de mentira (o
// Chromium dos testes não traz o Gemini Nano), como em ia.spec.ts. Dados INVENTADOS.
import { expect, type Page, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

const PRINTS = process.env.PRINTS_CLINICO;

async function print(page: Page, nome: string, info: { project: { name: string } }) {
  if (!PRINTS) return;
  const aparelho = info.project.name.startsWith('celular') ? 'celular' : 'pc';
  await page.screenshot({ path: `${PRINTS}/${nome}-${aparelho}.png`, fullPage: true });
}

/** IA de mentira: responde conforme a instrução de cada tarefa. */
async function iaDeMentira(page: Page) {
  await page.addInitScript(() => {
    (globalThis as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
      create: async (o?: { initialPrompts?: { content: string }[] }) => {
        const sistema = o?.initialPrompts?.[0]?.content ?? '';
        return {
          prompt: async () => {
            if (sistema.includes('evolução de uma sessão'))
              return [
                '## Demanda e objetivo da sessão',
                'Ansiedade antes de uma prova (inventado).',
                '## Procedimentos e técnicas',
                'Respiração diafragmática.',
                '## Observações',
                'Não registrado.',
                '## Encaminhamentos',
                'Praticar a respiração em casa.',
              ].join('\n');
            if (sistema.includes('próxima sessão'))
              return '- Ansiedade com provas aparece de novo (resumo inventado).';
            if (sistema.includes('supervisão')) return 'pessoa: Rafael\nlugar: Escola Inventada';
            if (sistema.includes('A partir da anamnese'))
              return 'meta: Dormir melhor | indicador: 7 h por noite';
            return 'ok';
          },
          destroy() {},
        };
      },
    };
  });
}

async function semIA(page: Page) {
  await page.addInitScript(() => {
    delete (globalThis as { LanguageModel?: unknown }).LanguageModel;
  });
}

async function abrirJuliana(page: Page) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: /Juliana Castro/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Juliana Castro', level: 1 })).toBeVisible();
}

/** Registra uma sessão pela ficha, com o texto dado na evolução. */
async function registrar(page: Page, evolucao: string) {
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await nova.getByLabel('Evolução', { exact: true }).fill(evolucao);
  await nova
    .getByRole('radiogroup', { name: 'Presença' })
    .getByRole('radio', { name: 'Presente' })
    .click();
  await nova.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect(nova.getByText('Sessão registrada.')).toBeVisible();
}

test('evolução estruturada: a IA propõe no modelo CFP, a psicóloga revisa e usa', async ({
  page,
}, info) => {
  await iaDeMentira(page);
  await usarExemplo(page);
  await abrirJuliana(page);
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await nova
    .getByLabel('Evolução', { exact: true })
    .fill('anotacoes soltas inventadas sobre prova');
  await nova.getByRole('button', { name: 'Evolução estruturada' }).click();
  const painel = page.getByRole('region', { name: 'Evolução estruturada' });
  await expect(painel.getByLabel('Modelo', { exact: true })).toHaveValue('cfp');
  await painel.getByRole('button', { name: 'Propor com IA' }).click();
  await expect(painel.getByLabel('Demanda e objetivo da sessão')).toHaveValue(
    'Ansiedade antes de uma prova (inventado).',
  );
  await expect(painel.getByLabel('Observações', { exact: true })).toHaveValue('');
  // Nada muda no registro antes de usar.
  await expect(nova.getByLabel('Evolução', { exact: true })).toHaveValue(
    'anotacoes soltas inventadas sobre prova',
  );
  await painel.getByLabel('Observações', { exact: true }).fill('Chegou agitada.');
  await print(page, '1-evolucao-estruturada', info);
  await painel.getByRole('button', { name: 'Usar na evolução' }).click();
  await expect(nova.getByLabel('Evolução', { exact: true })).toHaveValue(
    [
      'Demanda e objetivo da sessão:\nAnsiedade antes de uma prova (inventado).',
      'Procedimentos e técnicas:\nRespiração diafragmática.',
      'Observações:\nChegou agitada.',
      'Encaminhamentos:\nPraticar a respiração em casa.',
    ].join('\n\n'),
  );
  await nova.getByRole('button', { name: 'Desfazer evolução estruturada' }).click();
  await expect(nova.getByLabel('Evolução', { exact: true })).toHaveValue(
    'anotacoes soltas inventadas sobre prova',
  );
});

test('sem IA: a evolução estruturada fica para preencher à mão, no modelo das Configurações', async ({
  page,
}) => {
  await semIA(page);
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Transcrição e IA/ }).click();
  const config = page.getByRole('region', { name: 'Modelo de evolução' });
  await config.getByLabel('Modelo que já vem escolhido').selectOption('soap');
  await expect(config.getByText('Salvo.')).toBeVisible();

  await abrirJuliana(page);
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await nova.getByRole('button', { name: 'Evolução estruturada' }).click();
  const painel = page.getByRole('region', { name: 'Evolução estruturada' });
  await expect(painel.getByText('Sem IA neste aparelho: preencha as partes à mão.')).toBeVisible({
    timeout: 10_000,
  });
  await expect(painel.getByRole('button', { name: 'Propor com IA' })).toHaveCount(0);
  await painel.getByLabel('Subjetivo').fill('Relata cansaço.');
  await painel.getByLabel('Plano').fill('Retomar na próxima.');
  await painel.getByRole('button', { name: 'Usar na evolução' }).click();
  await expect(nova.getByLabel('Evolução', { exact: true })).toHaveValue(
    'Subjetivo:\nRelata cansaço.\n\nPlano:\nRetomar na próxima.',
  );
  // O "Antes da sessão" explica e mostra o que dá sem IA.
  const antes = page.getByRole('region', { name: 'Antes da sessão' });
  await expect(antes.getByText('Resumo com IA: não disponível neste aparelho.')).toBeVisible();
});

test('metas com nota por sessão, aliança pelo paciente e gráficos na ficha', async ({
  page,
}, info) => {
  await semIA(page);
  await usarExemplo(page);
  await abrirJuliana(page);
  await page.getByRole('tab', { name: 'Plano e metas' }).click();
  await page.getByRole('button', { name: 'Nova meta' }).click();
  await page.getByLabel('Meta', { exact: true }).fill('Dormir melhor (inventada)');
  await page.getByLabel('Indicador').fill('7 h por noite');
  // Dois toques rápidos criam uma meta só.
  await page.getByRole('button', { name: 'Adicionar meta' }).dblclick();
  await expect(page.getByRole('listitem', { name: 'Meta: Dormir melhor (inventada)' })).toHaveCount(
    1,
  );

  await page.getByRole('tab', { name: 'Atendimento' }).click();
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await nova.getByText(/Metas e aliança/).click();
  await nova
    .getByRole('radiogroup', { name: 'Progresso: Dormir melhor (inventada)' })
    .getByRole('radio', { name: '6' })
    .click();
  await nova.getByRole('button', { name: 'Paciente responde aqui' }).click();
  const perguntas = page.getByRole('dialog', { name: 'Perguntas para o paciente' });
  await expect(perguntas).toBeVisible();
  // Na tela do paciente, nada da ficha.
  await expect(perguntas.getByText('Dormir melhor')).toHaveCount(0);
  for (const grupo of await perguntas.getByRole('radiogroup').all())
    await grupo.getByRole('radio', { name: '8' }).click();
  await print(page, '3-alianca-paciente', info);
  await perguntas.getByRole('button', { name: 'Pronto, devolver para a psicóloga' }).click();
  await expect(nova.getByText('Respondida pelo paciente · média 8')).toBeVisible();
  await registrar(page, 'Sessão inventada com metas.');

  await page.getByRole('tab', { name: 'Plano e metas' }).click();
  await expect(
    page.getByRole('img', { name: /^Progresso: Dormir melhor \(inventada\): .* 6$/ }),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: /^Aliança: .* 8$/ })).toBeVisible();
  await print(page, '2-plano-e-metas', info);
});

test('antes da sessão: a IA resume sob demanda e o resumo fica guardado; também na Agenda', async ({
  page,
}, info) => {
  await iaDeMentira(page);
  await usarExemplo(page);
  await abrirJuliana(page);
  await registrar(page, 'Encaminhamentos:\nTrazer o diário do sono (inventado).');
  const antes = page.getByRole('region', { name: 'Antes da sessão' });
  await expect(antes).toContainText('Trazer o diário do sono (inventado).');
  await antes.getByRole('button', { name: 'Resumir com IA' }).click();
  await expect(antes).toContainText('Ansiedade com provas aparece de novo (resumo inventado).');
  await print(page, '4-antes-da-sessao', info);

  // Na Agenda, na sessão de hoje às 18:30, o mesmo cartão com o resumo guardado.
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('radiogroup', { name: /Visão/ }).getByRole('radio', { name: 'Dia' }).click();
  await page.getByRole('button', { name: 'Juliana Castro: antes da sessão' }).click();
  const naAgenda = page.getByRole('region', { name: 'Antes da sessão: Juliana Castro' });
  await expect(naAgenda).toContainText('resumo inventado');
  await print(page, '5-agenda-antes', info);
});

test('pacote para supervisão: pseudonimiza, revisa lado a lado, cifra e abre com a senha', async ({
  page,
}, info) => {
  await iaDeMentira(page);
  await usarExemplo(page);
  await abrirJuliana(page);
  await registrar(
    page,
    'Juliana contou que o Rafael da Escola Inventada ligou em 12/03/2026 para (11) 98765-4321.',
  );
  await page.getByRole('tab', { name: 'Documentos' }).click();
  await page.getByRole('link', { name: /Pacote para supervisão/ }).click();
  await expect(page.getByRole('heading', { name: 'Supervisão', level: 1 })).toBeVisible();
  await expect(page.getByLabel('Paciente', { exact: true })).toHaveValue(/.+/);
  await page.getByRole('button', { name: 'Tirar os dados que identificam' }).click();
  const direita = page.getByRole('textbox', { name: /^Para a supervisão: Sessão 1/ });
  await expect(direita).toHaveValue(
    '[PACIENTE] contou que o [PESSOA 1] da [LUGAR 1] ligou em [DATA] para [CONTATO].',
  );
  await print(page, '6-supervisao-revisao', info);

  await page.getByLabel('Conferi o texto da direita').check();
  await page.getByLabel('Senha do arquivo').fill('frase longa da supervisao');
  await page.getByLabel('Repita a senha').fill('frase longa da supervisao');
  const baixou = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar arquivo cifrado' }).click();
  const arquivo = await baixou;
  expect(arquivo.suggestedFilename()).toMatch(/\.psixia-supervisao$/);
  const caminho = await arquivo.path();

  await page.getByRole('radio', { name: 'Abrir pacote' }).click();
  await page.getByLabel('Arquivo').setInputFiles(caminho);
  await page.getByLabel('Senha', { exact: true }).fill('senha errada qualquer');
  await page.getByRole('button', { name: 'Abrir', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Senha errada.');
  await page.getByLabel('Senha', { exact: true }).fill('frase longa da supervisao');
  await page.getByRole('button', { name: 'Abrir', exact: true }).click();
  const aberto = page.getByRole('region', { name: 'Material para supervisão' });
  await expect(aberto).toContainText('[PACIENTE] contou que o [PESSOA 1]');
  await expect(aberto).not.toContainText('Juliana');
});

test('horas de supervisão: registra e soma', async ({ page }, info) => {
  await semIA(page);
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: 'Supervisão' }).click();
  await page.getByRole('radio', { name: 'Horas' }).click();
  await page.getByLabel('Minutos').fill('90');
  await page.getByLabel('Supervisora ou supervisor').fill('Supervisora Inventada');
  // Dois toques rápidos registram uma supervisão só.
  await page.getByRole('button', { name: 'Registrar', exact: true }).dblclick();
  const lista = page.getByRole('list', { name: 'Supervisões registradas' });
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  await expect(lista).toContainText('1 h 30 min');
  await expect(lista).toContainText('Supervisora Inventada');
  await print(page, '7-horas-supervisao', info);
});
