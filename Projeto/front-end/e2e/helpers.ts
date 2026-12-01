import { expect, type Locator, type Page } from '@playwright/test';

const GRAB_OFFSET = 12;

export async function loginInDevMode(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Entrar (modo desenvolvimento)' }).click();
  await expect(page.getByRole('heading', { name: 'Meus projetos' })).toBeVisible();
}

export function workspaceBlock(page: Page, text: string): Locator {
  return page.locator('.blocklyBlockCanvas .blocklyDraggable').filter({ hasText: text }).last();
}

export function codePanel(page: Page): Locator {
  return page.getByLabel('Código Portugol gerado');
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Elemento sem posição na tela');
  return box;
}

async function openCategory(page: Page, category: string): Promise<void> {
  await page.getByRole('treeitem', { name: category }).click();
  await expect(page.locator('.blocklyToolboxFlyout')).toBeVisible();
}

export async function dragFromToolbox(
  page: Page,
  category: string,
  blockText: string,
  target: { x: number; y: number },
): Promise<void> {
  await openCategory(page, category);
  const source = page.locator('.blocklyToolboxFlyout .blocklyDraggable').filter({ hasText: blockText }).first();
  const box = await boxOf(source);

  await page.mouse.move(box.x + GRAB_OFFSET, box.y + GRAB_OFFSET);
  await page.mouse.down();
  await page.mouse.move(box.x + GRAB_OFFSET + 40, box.y + GRAB_OFFSET + 10, { steps: 5 });
  await page.mouse.move(target.x + GRAB_OFFSET, target.y + GRAB_OFFSET, { steps: 15 });
  await page.mouse.up();
}

export async function dropOnEmptyArea(
  page: Page,
  category: string,
  blockText: string,
  offset = { x: 420, y: 60 },
): Promise<void> {
  const area = await boxOf(page.getByRole('region', { name: 'Área de montagem dos blocos' }));
  await dragFromToolbox(page, category, blockText, { x: area.x + offset.x, y: area.y + offset.y });
}

export async function dropBelow(
  page: Page,
  anchor: Locator,
  category: string,
  blockText: string,
): Promise<void> {
  const box = await boxOf(anchor.locator('> .blocklyPath').first());
  await dragFromToolbox(page, category, blockText, { x: box.x, y: box.y + box.height });
}

export async function dropInside(
  page: Page,
  container: Locator,
  category: string,
  blockText: string,
): Promise<void> {
  const box = await boxOf(container.locator('> .blocklyPath').first());
  await dragFromToolbox(page, category, blockText, { x: box.x + 24, y: box.y + 48 });
}
