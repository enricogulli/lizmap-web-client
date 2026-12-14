// @ts-check
import { test, expect } from '@playwright/test';
import { ProjectPage } from './pages/project';

test.describe('Layer order', () => {

    test('Layer order in map and popups', async ({ page }) => {
        const project = new ProjectPage(page, 'layer_order');
        await project.open();

        // Assert layers order is as defined in QGIS
        expect(await page.evaluate(() => lizMap.mainLizmap.map.getLayerByName('quartiers').getZIndex())).toEqual(0);
        expect(await page.evaluate(() => lizMap.mainLizmap.map.getLayerByName('sousquartiers').getZIndex())).toEqual(1);
        expect(await page.evaluate(() => lizMap.mainLizmap.map.getLayerByName('tramway_lines').getZIndex())).toEqual(2);
        expect(await page.evaluate(() => lizMap.mainLizmap.map.getLayerByName('tramway_stops').getZIndex())).toEqual(3);

        // Assert popups order is as defined in QGIS
        await page.locator('#newOlMap').click({
            position: {
                x: 428,
                y: 260
            }
        });

        let popups = page.locator(".lizmapPopupSingleFeature");
        await expect(popups).toHaveCount(4);

        await expect(popups.nth(0)).toHaveAttribute("data-layer-id", "tramway_stops_437c64d6_adbb_4018_95d6_1f8f8cd6a81c");
        await expect(popups.nth(1)).toHaveAttribute("data-layer-id", "tramway_lines_684f9541_dd3a_4f2d_9233_89f379413a18");
        await expect(popups.nth(2)).toHaveAttribute("data-layer-id", "sousquartiers_274734f2_9aee_4acd_abaf_ba5692d1fd20");
        await expect(popups.nth(3)).toHaveAttribute("data-layer-id", "quartiers_9226ee56_fa1c_44f8_8447_5be0815dd424");
    });

    test('Change the layers order from the layer tree', { tag: ['@readonly'] }, async ({ page }) => {
        const project = new ProjectPage(page, 'layer_order');
        await project.open();

        const zIndex = name => page.evaluate(n => lizMap.mainLizmap.map.getLayerByName(n).getZIndex(), name);
        const zIndexes = async () => ({
            quartiers: await zIndex('quartiers'),
            sousquartiers: await zIndex('sousquartiers'),
            tramway_lines: await zIndex('tramway_lines'),
            tramway_stops: await zIndex('tramway_stops'),
        });
        const initialZIndexes = await zIndexes();

        const reorderButton = page.locator('#layers-reorder');
        const resetButton = page.locator('#layers-reorder-reset');
        const moveButtons = page.locator('lizmap-treeview .layer-move');

        // Not in edition mode
        await expect(moveButtons).toHaveCount(0);
        await expect(resetButton).toBeHidden();

        // Edition mode
        await reorderButton.click();
        await expect(reorderButton).toHaveAttribute('aria-pressed', 'true');
        await expect(resetButton).toBeVisible();
        await expect(resetButton).toBeDisabled();
        await expect(moveButtons).not.toHaveCount(0);

        // Move up the second layer of the tramway group
        const tramwayItems = page.getByTestId('tramway').locator('> ul > li[data-testid]');
        const [first, second] = await tramwayItems.evaluateAll(lis => lis.map(li => li.dataset.testid));
        await expect(page.getByTestId(first).locator('> div .layer-move-up')).toBeDisabled();
        await page.getByTestId(second).locator('> div .layer-move-up').click();

        await expect(tramwayItems.nth(0)).toHaveAttribute('data-testid', second);
        await expect(tramwayItems.nth(1)).toHaveAttribute('data-testid', first);
        await expect(resetButton).toBeEnabled();
        let currentZIndexes = await zIndexes();
        // the moved layer is drawn above the other one
        expect(currentZIndexes[second]).toBeGreaterThan(currentZIndexes[first]);
        // the other layers keep their order
        expect(currentZIndexes.quartiers).toEqual(initialZIndexes.quartiers);
        expect(currentZIndexes.sousquartiers).toEqual(initialZIndexes.sousquartiers);
        // the zIndex values are only exchanged
        expect(Object.values(currentZIndexes).sort()).toEqual(Object.values(initialZIndexes).sort());

        // Move it down: drawn below the other one
        await page.getByTestId(second).locator('> div .layer-move-down').click();
        await expect(tramwayItems.nth(0)).toHaveAttribute('data-testid', first);
        currentZIndexes = await zIndexes();
        expect(currentZIndexes[second]).toBeLessThan(currentZIndexes[first]);

        // Drag the first item of the layer tree to the bottom with a long press
        const rootItems = page.locator('lizmap-treeview > ul > li[data-testid]');
        const rootNames = await rootItems.evaluateAll(lis => lis.map(li => li.dataset.testid));
        const dragged = page.getByTestId(rootNames[0]).locator('> div:not(.expandable) label');
        // the whole last item: it can be an expanded group
        const lastItem = page.getByTestId(rootNames.at(-1));
        const from = await dragged.boundingBox();
        const to = await lastItem.boundingBox();
        await page.mouse.move(from.x + 10, from.y + from.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(500);
        await page.mouse.move(to.x + 10, to.y + to.height - 2, { steps: 10 });
        await expect(page.locator('.lizmap-treeview-reorder-ghost')).toHaveCount(1);
        await expect(page.getByTestId(rootNames[0])).toHaveClass(/reorder-dragged/);
        await page.mouse.up();
        await expect(page.locator('.lizmap-treeview-reorder-ghost')).toHaveCount(0);
        await expect(rootItems.last()).toHaveAttribute('data-testid', rootNames[0]);

        // Restore the order of the project
        await resetButton.click();
        await expect(resetButton).toBeDisabled();
        for (const [index, name] of rootNames.entries()) {
            await expect(rootItems.nth(index)).toHaveAttribute('data-testid', name);
        }
        expect(await zIndexes()).toEqual(initialZIndexes);

        // Leave the edition mode
        await reorderButton.click();
        await expect(reorderButton).toHaveAttribute('aria-pressed', 'false');
        await expect(moveButtons).toHaveCount(0);
        await expect(resetButton).toBeHidden();
    });
});
