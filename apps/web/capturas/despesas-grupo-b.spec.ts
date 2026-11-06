// Capturas do grupo B (Despesas e impostos). Não vai para o repositório.
import { expect, type Page, test } from '@playwright/test';
import { entrarNoApp } from '../tests/apoio';

const SAIDA = process.env.SAIDA ?? '/tmp/capturas';
const PDF = {
  name: 'recibo-inventado.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n% comprovante inventado\n'),
};

async function ir(page: Page, url: string) {
  await page.evaluate((u) => {
    location.hash = `#${u}`;
  }, url);
  await page.waitForTimeout(2000);
}

async function despesa(
  page: Page,
  d: {
    data: string;
    valor: string;
    cat: string;
    desc: string;
    rateio?: string;
    rec?: boolean;
    pdf?: boolean;
  },
) {
  await page.getByRole('button', { name: 'Nova despesa' }).click();
  const f = page.getByRole('form', { name: 'Nova despesa' });
  await f.getByLabel('Data do pagamento').fill(d.data);
  await f.getByLabel('Valor (R$)').fill(d.valor);
  await f.getByLabel('Categoria').selectOption({ label: d.cat });
  await f.getByLabel('Descrição').fill(d.desc);
  if (d.rateio)
    await f.getByLabel('Parte do consultório', { exact: true }).selectOption({ label: d.rateio });
  if (d.rec) await f.getByLabel('Repete todo mês').check();
  if (d.pdf) await f.getByLabel('Comprovante (foto ou PDF)').setInputFiles(PDF);
  await f.getByRole('button', { name: 'Salvar' }).click();
  await expect(f).toBeHidden();
}

test('despesas e impostos', async ({ page }, info) => {
  test.setTimeout(400_000);
  const qual = info.project.name;
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning')
      console.log('CONSOLE', m.text().slice(0, 400));
  });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.clock.setSystemTime(new Date('2026-11-24T10:00:00-03:00'));
  await entrarNoApp(page);
  await ir(page, '/configuracoes/banco');
  await page.getByRole('button', { name: 'Carregar banco de exemplo' }).click();
  await expect(page.getByRole('button', { name: 'Carregar banco de exemplo' })).toBeEnabled({
    timeout: 180_000,
  });
  await page.waitForTimeout(1500);

  await ir(page, '/financeiro/despesas?aba=livro');
  await page.getByLabel('Mês', { exact: true }).fill('2026-10');
  await despesa(page, {
    data: '2026-10-05',
    valor: '1.200,00',
    cat: 'Aluguel ou sublocação da sala',
    desc: 'Sala do centro',
    rec: true,
    pdf: true,
  });
  await despesa(page, {
    data: '2026-10-10',
    valor: '480,00',
    cat: 'Condomínio',
    desc: 'Condomínio de casa',
    rateio: '1/5',
    rec: true,
  });
  await despesa(page, {
    data: '2026-10-12',
    valor: '119,90',
    cat: 'Internet',
    desc: 'Fibra',
    rec: true,
    pdf: true,
  });
  await despesa(page, {
    data: '2026-10-20',
    valor: '86,00',
    cat: 'Material de consumo',
    desc: 'Papelaria e lenços',
  });
  await despesa(page, {
    data: '2026-10-28',
    valor: '3.400,00',
    cat: 'Equipamentos e móveis',
    desc: 'Notebook novo',
  });
  await page.getByLabel('Mês', { exact: true }).fill('2026-11');
  await page
    .getByRole('button', { name: /Lançar/ })
    .first()
    .click();
  await page.waitForTimeout(800);

  // Sala por hora e CRP em parcelas.
  await ir(page, '/financeiro/despesas?aba=sala');
  await page.getByLabel('Atendo em sala sublocada').check();
  await page.getByLabel('Valor da hora (R$)').fill('35,00');
  await page.getByLabel('Nome da sala').fill('Sala Jardim (sublocação)');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SAIDA}/${qual}-sala.png`, fullPage: true });

  await ir(page, '/financeiro/despesas?aba=formacao');
  await page.getByRole('button', { name: 'Registrar' }).click();
  const f = page.getByRole('form', { name: 'Registrar formação' });
  await f.getByLabel('Data').fill('2026-11-03');
  await f.getByLabel('O quê').fill('Supervisão clínica em grupo');
  await f.getByLabel('Supervisora ou instituição').fill('Supervisora Inventada');
  await f.getByLabel('Horas').fill('2');
  await f.getByLabel('Valor pago (R$)').fill('280,00');
  await f.getByLabel('Certificado (foto ou PDF)').setInputFiles(PDF);
  await f.getByRole('button', { name: 'Salvar' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SAIDA}/${qual}-formacao.png`, fullPage: true });

  await ir(page, '/financeiro/despesas?aba=livro');
  await page.screenshot({ path: `${SAIDA}/${qual}-livro-caixa.png`, fullPage: true });
  await page.getByRole('button', { name: 'Nova despesa' }).click();
  await page
    .getByRole('form', { name: 'Nova despesa' })
    .getByLabel('Categoria')
    .selectOption({ label: 'Supervisão' });
  await page.screenshot({ path: `${SAIDA}/${qual}-nova-despesa.png`, fullPage: true });
  await page.getByRole('button', { name: 'Cancelar' }).click();

  for (const aba of ['carne', 'obrigacoes', 'simulador', 'contador']) {
    await ir(page, `/financeiro/despesas?aba=${aba}`);
    await page.screenshot({ path: `${SAIDA}/${qual}-${aba}.png`, fullPage: true });
  }
  await ir(page, '/financeiro');
  await page.screenshot({ path: `${SAIDA}/${qual}-financeiro.png` });
  await ir(page, '/painel');
  await expect(page.getByRole('region', { name: 'Lembretes de impostos' })).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SAIDA}/${qual}-inicio.png` });
  await page
    .getByRole('navigation', { name: 'Principal' })
    .filter({ visible: true })
    .getByRole('link', { name: 'Agenda' })
    .click();
  await expect(page.getByRole('heading', { name: 'Agenda', level: 1 })).toBeVisible();
  await page.getByRole('radio', { name: 'Mês' }).click();
  await expect(page.getByRole('region', { name: 'Vencimentos nestes dias' })).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SAIDA}/${qual}-agenda.png` });
});
