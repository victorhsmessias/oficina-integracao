import { expect, test } from '@playwright/test';
import {
  codePanel,
  dropBelow,
  dropInside,
  dropOnEmptyArea,
  loginInDevMode,
  workspaceBlock,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await loginInDevMode(page);
});

test('faz login e logout', async ({ page }) => {
  await expect(page.getByText('Olá, Estudante Teste')).toBeVisible();

  await page.getByRole('button', { name: 'Sair' }).click();

  await expect(page.getByRole('button', { name: 'Entrar (modo desenvolvimento)' })).toBeVisible();
  await page.goto('/projetos');
  await expect(page).toHaveURL(/\/login$/);
});

test('monta um programa com blocos e gera o código Portugol', async ({ page }) => {
  await page.getByRole('link', { name: '+ Novo projeto' }).click();
  await expect(page.getByText(/arraste blocos/i)).toBeVisible();

  await dropOnEmptyArea(page, 'Movimento', 'Andar para frente');
  await expect(codePanel(page)).toContainText('andarParaFrente()');

  await dropBelow(page, workspaceBlock(page, 'Andar para frente'), 'Repetição', 'Repetir');
  const problems = page.getByLabel('Problemas nos blocos');
  await expect(problems).toContainText('O bloco "Repetir 3 vezes" está vazio.');
  await expect(page.getByRole('button', { name: 'Copiar código' })).toBeDisabled();
  await expect(page.locator('.blocklyWarningIcon')).toHaveCount(1);

  await dropInside(page, workspaceBlock(page, 'Repetir'), 'Movimento', 'Virar à direita');

  await expect(problems).toBeHidden();
  await expect(page.locator('.blocklyWarningIcon')).toHaveCount(0);
  await expect(codePanel(page)).toHaveText(
    [
      '// Código gerado pelo ELLP Blocos',
      'programa',
      '{',
      '\tfuncao inicio()',
      '\t{',
      '\t\tandarParaFrente()',
      '\t\tpara (inteiro i = 1; i <= 3; i++)',
      '\t\t{',
      '\t\t\tvirarDireita()',
      '\t\t}',
      '\t}',
      '}',
    ].join('\n'),
  );
  await expect(page.getByRole('button', { name: 'Copiar código' })).toBeEnabled();
});

test('gera o condicional Se a partir do bloco de condição', async ({ page }) => {
  await page.getByRole('link', { name: '+ Novo projeto' }).click();

  await dropOnEmptyArea(page, 'Condição', 'então');
  await expect(page.getByLabel('Problemas nos blocos')).toContainText(
    'O bloco "Se há obstáculo à frente então" está vazio.',
  );

  await dropInside(page, workspaceBlock(page, 'então'), 'Movimento', 'Virar à esquerda');

  await expect(codePanel(page)).toContainText('se (obstaculoAFrente())');
  await expect(codePanel(page)).toContainText('virarEsquerda()');
});

test('o robô executa o programa e anda no mapa', async ({ page }) => {
  await page.getByRole('link', { name: '+ Novo projeto' }).click();
  const robot = page.getByTestId('simulator-robot');
  await expect(robot).toHaveAttribute('data-x', '0');
  await expect(robot).toHaveAttribute('data-y', '7');

  await dropOnEmptyArea(page, 'Movimento', 'Andar para frente');
  await dropBelow(page, workspaceBlock(page, 'Andar para frente'), 'Movimento', 'Andar para frente');
  await dropBelow(page, workspaceBlock(page, 'Andar para frente'), 'Movimento', 'Virar à esquerda');
  await dropBelow(page, workspaceBlock(page, 'Virar à esquerda'), 'Repetição', 'Repetir');
  await dropInside(page, workspaceBlock(page, 'Repetir'), 'Movimento', 'Andar para frente');

  await page.getByLabel('Velocidade').selectOption('rapido');
  await page.getByRole('button', { name: '▶ Executar' }).click();

  await expect(page.getByTestId('simulator-status')).toContainText(
    'Programa concluído, mas o robô ainda não chegou na estrela.',
  );
  await expect(robot).toHaveAttribute('data-x', '2');
  await expect(robot).toHaveAttribute('data-y', '4');
  await expect(robot).toHaveAttribute('data-heading', 'north');

  await page.getByRole('button', { name: '↺ Reiniciar' }).click();
  await expect(robot).toHaveAttribute('data-y', '7');
});

test('o robô para ao bater em um obstáculo', async ({ page }) => {
  await page.getByRole('link', { name: '+ Novo projeto' }).click();
  await dropOnEmptyArea(page, 'Repetição', 'Repetir');
  await dropInside(page, workspaceBlock(page, 'Repetir'), 'Movimento', 'Andar para frente');

  await page.getByLabel('Velocidade').selectOption('rapido');
  await page.getByRole('button', { name: '▶ Executar' }).click();

  await expect(page.getByTestId('simulator-status')).toContainText('Opa! O robô bateu em um obstáculo.');
  await expect(page.getByTestId('simulator-robot')).toHaveAttribute('data-x', '2');
});

test('salva, reabre e exclui um projeto', async ({ page }) => {
  await page.getByRole('link', { name: '+ Novo projeto' }).click();
  await page.getByLabel('Nome do projeto').fill('Robô no labirinto');
  await dropOnEmptyArea(page, 'Movimento', 'Andar para trás');
  await expect(codePanel(page)).toContainText('andarParaTras()');

  await page.getByRole('button', { name: 'Salvar' }).click();

  await expect(page.getByText('Projeto salvo ✓')).toBeVisible();
  await expect(page).toHaveURL(/\/editor\/[0-9a-f-]{36}$/);
  const projectUrl = page.url();

  await page.getByRole('link', { name: '← Meus projetos' }).click();
  const card = page.getByRole('listitem').filter({ hasText: 'Robô no labirinto' });
  await expect(card).toBeVisible();

  await card.getByRole('link', { name: 'Abrir Robô no labirinto' }).click();
  await expect(page).toHaveURL(projectUrl);
  await expect(page.getByLabel('Nome do projeto')).toHaveValue('Robô no labirinto');
  await expect(codePanel(page)).toContainText('andarParaTras()');
  await expect(page.getByText('Tudo salvo ✓')).toBeVisible();

  await page.reload();
  await expect(codePanel(page)).toContainText('andarParaTras()');

  await page.getByRole('link', { name: '← Meus projetos' }).click();
  await card.getByRole('button', { name: 'Excluir Robô no labirinto' }).click();
  await page.getByRole('button', { name: 'Confirmar exclusão de Robô no labirinto' }).click();

  await expect(card).toBeHidden();
  await expect(page.getByText(/ainda não tem projetos salvos/i)).toBeVisible();
});

test('pede confirmação antes de sair com alterações não salvas', async ({ page }) => {
  await page.getByRole('link', { name: '+ Novo projeto' }).click();
  await dropOnEmptyArea(page, 'Movimento', 'Andar para frente');

  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('link', { name: '← Meus projetos' }).click();
  await expect(page).toHaveURL(/\/editor$/);

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('link', { name: '← Meus projetos' }).click();
  await expect(page.getByRole('heading', { name: 'Meus projetos' })).toBeVisible();
});
