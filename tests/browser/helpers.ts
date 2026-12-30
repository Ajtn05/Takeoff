import { expect, type Page } from '@playwright/test';
import type { TrainingMap } from '../../src/maps/maps';
import type { ObserverMode } from '../../src/rendering/world';
import type { ViewLayout } from '../../src/ui/layouts';

const toggles = {
  menu: '#menu-toggle',
  location: '#location-toggle',
  view: '#view-toggle',
  gallery: '#gallery-toggle',
  instruments: '#panel-collapse',
};

export async function openPanel(page: Page, name: keyof typeof toggles) {
  const toggle = page.locator(toggles[name]);
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

export async function closePanel(page: Page) {
  await page.locator('.hud-panel:visible header [data-dismiss]').click();
  await expect(page.locator('.hud-panel:visible')).toHaveCount(0);
}

export async function openFlightDialog(
  page: Page,
  name: 'Pair phone' | 'Drone parameters' | 'Guide',
) {
  await openPanel(page, 'menu');
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page.locator('#flight-menu')).toBeHidden();
}

export async function chooseLayout(page: Page, layout: ViewLayout) {
  await openPanel(page, 'view');
  await page.locator(`[data-layout-option="${layout}"]`).click();
  await expect(page.locator('#stage')).toHaveAttribute('data-layout', layout);
  await closePanel(page);
}

export async function setObserver(page: Page, mode: ObserverMode) {
  await openPanel(page, 'view');
  await page.locator('#observer-mode').selectOption(mode);
  await expect(page.locator('#observer-view')).toHaveAttribute('data-mode', mode);
  await closePanel(page);
}

export async function selectMap(page: Page, map: TrainingMap['id']) {
  await openPanel(page, 'location');
  const select = page.getByRole('combobox', { name: 'Choose a map' });
  await select.selectOption(map);
  await expect(select).toBeEnabled({ timeout: 20_000 });
  await expect(select).toHaveValue(map);
  await closePanel(page);
}

export async function selectSpeed(page: Page, speed: string) {
  await openPanel(page, 'location');
  await page.getByRole('combobox', { name: 'Flight speed limit' }).selectOption(speed);
  await closePanel(page);
}
