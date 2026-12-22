// Fotos de todas as telas, para comparar o padrão de layout (thread "Padronizar layouts", 20/11).
// Uso: cd apps/web && SAIDA=/pasta npx playwright test -c playwright.layouts.config.ts
import { expect, type Page, test } from '@playwright/test';
import { entrarNoApp } from '../tests/apoio';

const SAIDA = process.env.SAIDA ?? '/tmp/layouts';

async function ir(page: Page, url: string) {
  await page.evaluate((u) => {
    location.hash = `#${u}`;
  }, url);
  await page.waitForTimeout(1800);
}

const TELAS: [nome: string, url: string, clique?: string][] = [
  ['painel', '/painel'],
  ['agenda', '/agenda'],
  ['agenda-pedidos', '/agenda/pedidos'],
  ['pacientes', '/pacientes'],
  ['pacientes-novo', '/pacientes/novo'],
  ['pacientes-espera', '/pacientes/espera'],
  ['pacientes-supervisao', '/pacientes/supervisao'],
  ['ficha', '/pacientes/11'],
  ['ficha-sessoes', '/pacientes/11?secao=sessoes'],
  ['ficha-plano', '/pacientes/11?secao=plano'],
  ['ficha-financeiro', '/pacientes/11?secao=financeiro'],
  ['ficha-anamnese', '/pacientes/11?secao=anamnese'],
  ['ficha-historico', '/pacientes/11?secao=historico'],
  ['ficha-questionarios', '/pacientes/11?secao=questionarios'],
  ['ficha-documentos', '/pacientes/11?secao=documentos'],
  ['ficha-casa', '/pacientes/11?secao=casa'],
  ['ficha-prontuario', '/pacientes/11?secao=prontuario'],
  ['ficha-cadastro', '/pacientes/11?secao=cadastro'],
  ['ficha-editar', '/pacientes/11/editar'],
  ['sessao-nova', '/pacientes/11/sessoes/nova'],
  ['financeiro', '/financeiro'],
  ['financeiro-despesas', '/financeiro/despesas'],
  ['financeiro-recibos', '/financeiro/recibos'],
  ['financeiro-mes', '/financeiro/2026-10'],
  ['campanhas', '/campanhas'],
  // Com um terceiro item, a captura clica antes no botão com esse nome (o começo dele).
  ['campanhas-aberta', '/campanhas', 'Recuperar'],
  ['campanhas-criar', '/campanhas', 'Criar campanha'],
  ['campanhas-whatsapp', '/campanhas/whatsapp-business'],
  ['campanhas-google', '/campanhas/perfil-google'],
  ['configuracoes', '/configuracoes'],
  ['cfg-seguranca', '/configuracoes/seguranca'],
  ['cfg-licenca', '/configuracoes/licenca'],
  ['cfg-profissional', '/configuracoes/profissional'],
  ['cfg-identidade', '/configuracoes/identidade'],
  ['cfg-documentos', '/configuracoes/documentos'],
  ['cfg-lgpd', '/configuracoes/lgpd'],
  ['cfg-rede', '/configuracoes/rede'],
  ['cfg-lixeira', '/configuracoes/lixeira'],
  ['cfg-ajuda', '/configuracoes/ajuda'],
  ['cfg-formularios', '/configuracoes/formularios'],
  ['cfg-questionarios', '/configuracoes/questionarios'],
  ['cfg-sair', '/configuracoes/sair'],
  ['cfg-banco', '/configuracoes/banco'],
  ['cfg-planilhas', '/configuracoes/planilhas'],
  ['cfg-convenios', '/configuracoes/convenios'],
  ['cfg-transcricao', '/configuracoes/transcricao'],
  ['cfg-palavras', '/configuracoes/palavras'],
  ['cfg-agenda', '/configuracoes/agenda'],
  ['cfg-horarios', '/configuracoes/horarios'],
  ['cfg-sincronizacao', '/configuracoes/sincronizacao'],
  ['cfg-tarefas', '/configuracoes/tarefas'],
  ['receber', '/receber'],
];

test('layouts', async ({ page }, info) => {
  test.setTimeout(900_000);
  const qual = info.project.name;
  // HORA=2026-12-21T14:40:00-03:00 fixa o relógio (o Início mostra o dia pela hora).
  if (process.env.HORA) await page.clock.setFixedTime(new Date(process.env.HORA));
  await entrarNoApp(page);
  await ir(page, '/configuracoes/banco');
  await page.getByRole('button', { name: 'Carregar banco de exemplo' }).click();
  await expect(page.getByRole('button', { name: 'Carregar banco de exemplo' })).toBeEnabled({
    timeout: 180_000,
  });
  await page.waitForTimeout(1500);
  const so = process.env.SO?.split(',');
  await ir(page, '/pacientes');
  const href = await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link')
    .nth(2)
    .getAttribute('href');
  const id = /pacientes\/([^/?#]+)/.exec(href ?? '')?.[1] ?? '11';
  for (const [nome, url0, clique] of TELAS) {
    if (so && !so.includes(nome)) continue;
    const url = url0.replace('/11', `/${id}`);
    // A ficha só lê ?secao ao abrir: sai dela antes, para a aba pedida valer.
    if (url.includes('?secao=')) await ir(page, '/pacientes');
    await ir(page, url);
    if (clique) {
      await page
        .getByRole('button', { name: new RegExp(`^${clique}`) })
        .first()
        .click();
      await page.waitForTimeout(600);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    // A foto da página inteira reinicia as animações de entrada (o Chromium refaz a tela): em
    // vez dela, a janela cresce até caber tudo, espera as animações e fotografa a janela.
    const janela = page.viewportSize();
    const altura = await page.evaluate(() => document.documentElement.scrollHeight);
    // JANELA=1: só a janela (as telas da página inicial têm tamanho fixo).
    if (!process.env.JANELA && janela && altura > janela.height) {
      await page.setViewportSize({ width: janela.width, height: altura });
      await page.waitForTimeout(1500);
    }
    await page.screenshot({
      path: `${SAIDA}/${qual}${process.env.ESCURO ? '-escuro' : ''}/${nome}.png`,
    });
    if (janela) await page.setViewportSize(janela);
    // Largura útil: quanto do <main> o conteúdo ocupa.
    const medida = await page.evaluate(() => {
      const main = document.querySelector('main');
      const filhos = main ? [...main.querySelectorAll('h1')] : [];
      const h1 = filhos[0]?.getBoundingClientRect();
      const larg = document.documentElement.scrollWidth;
      return { h1x: h1 ? Math.round(h1.x) : null, larg, vw: innerWidth };
    });
    console.log(qual, nome, JSON.stringify(medida));
    if (process.env.DUMP) {
      console.log(
        await page.evaluate(
          (sel) =>
            [...document.querySelectorAll(sel)]
              .map((e) => {
                const r = e.getBoundingClientRect();
                return `${e.className.toString().slice(0, 60)} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} op=${getComputedStyle(e).opacity}`;
              })
              .join('\n'),
          process.env.DUMP,
        ),
      );
    }
  }
  if (!so || so.includes('sessao')) {
    await ir(page, `/pacientes/${id}`);
    const links = await page
      .locator('a[href*="/sessoes/"]')
      .evaluateAll((as) =>
        as.map((a) => a.getAttribute('href') ?? '').filter((h) => !h.endsWith('/nova')),
      );
    const sessao = /sessoes\/([^/?#]+)/.exec(links[0] ?? '')?.[1];
    if (sessao) {
      await ir(page, `/pacientes/${id}/sessoes/${sessao}`);
      await page.screenshot({
        path: `${SAIDA}/${qual}${process.env.ESCURO ? '-escuro' : ''}/sessao.png`,
        fullPage: true,
      });
    }
  }
});
