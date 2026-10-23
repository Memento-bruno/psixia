// Passos comuns dos testes de tela da Fase 5 em diante.
import { expect, type Page } from '@playwright/test';
import { fazerKit } from './kit-apoio';

export const SENHA = 'uma senha de teste';

export async function criarSenha(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Crie a senha do Psixia' })).toBeVisible();
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar e entrar' }).click();
  await fazerKit(page);
  await expect(page.getByRole('heading', { name: 'Pacientes', level: 1 })).toBeVisible({
    timeout: 20_000,
  });
}

export async function usarExemplo(page: Page) {
  await criarSenha(page);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();
}

export const nav = (page: Page) =>
  page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });

/** Entra pela tela de senha e espera a tela `titulo` (a mesma de antes de bloquear). */
export async function desbloquear(page: Page, titulo = 'Pacientes') {
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: titulo, level: 1 })).toBeVisible({
    timeout: 20_000,
  });
}
