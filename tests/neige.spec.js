// Neige des fêtes : active du 1er décembre au 6 janvier, sans gêner les clics, désactivable.
const { test, expect } = require('@playwright/test');

async function ouvrir(page, query) {
    await page.route(url => !url.href.startsWith('http://127.0.0.1:4173/'), r => r.abort());
    await page.goto('/index.html' + query);
    await page.waitForTimeout(600);
}

test('?neige=1 force la neige : un canvas qui ne capte aucun clic', async ({ page }) => {
    await ouvrir(page, '?neige=1');
    const canvas = page.locator('canvas#neige');
    await expect(canvas).toHaveCount(1);
    await expect(canvas).toHaveCSS('pointer-events', 'none');
    await expect(canvas).toHaveAttribute('aria-hidden', 'true');
});

test('?neige=off coupe la neige', async ({ page }) => {
    await ouvrir(page, '?neige=off');
    await expect(page.locator('canvas#neige')).toHaveCount(0);
});

test('hors saison (7 janvier au 30 novembre) : pas de neige sans ?neige=1', async ({ page }) => {
    await page.addInitScript(() => {
        const Vraie = Date;
        const faux = new Vraie(2027, 5, 15, 12, 0, 0).getTime(); // 15 juin
        // eslint-disable-next-line no-global-assign
        Date = class extends Vraie { constructor(...a) { super(...(a.length ? a : [faux])); } static now() { return faux; } };
    });
    await ouvrir(page, '');
    await expect(page.locator('canvas#neige')).toHaveCount(0);
});

test('en saison (26 décembre) : la neige est là sans paramètre', async ({ page }) => {
    await page.addInitScript(() => {
        const Vraie = Date;
        const faux = new Vraie(2026, 11, 26, 12, 0, 0).getTime();
        // eslint-disable-next-line no-global-assign
        Date = class extends Vraie { constructor(...a) { super(...(a.length ? a : [faux])); } static now() { return faux; } };
    });
    await ouvrir(page, '');
    await expect(page.locator('canvas#neige')).toHaveCount(1);
});
