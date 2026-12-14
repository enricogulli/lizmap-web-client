import { expect } from 'chai';

import { readFileSync } from 'fs';

import { Config } from 'assets/src/modules/Config.js';
import { State } from 'assets/src/modules/State.js';
import { getPrintLayersParameters } from 'assets/src/modules/PrintLayers.js';
import { LayerTreeGroupState, TreeRootState } from 'assets/src/modules/state/LayerTree.js';

/**
 * Build the state of a project from the test data
 * @param {string} name - The project name
 * @returns {State} The project state
 */
function getState(name) {
    const capabilities = JSON.parse(readFileSync(`./tests/js-units/data/${name}-capabilities.json`, 'utf8'));
    const config = JSON.parse(readFileSync(`./tests/js-units/data/${name}-config.json`, 'utf8'));
    return new State(new Config(config, capabilities));
}

/**
 * Names of the movable children of a layer tree group
 * @param {LayerTreeGroupState} group - The layer tree group
 * @returns {string[]} The names
 */
function childNames(group) {
    return group.movableChildren.map(item => item.name);
}

/**
 * Layer order of every exploded map layer, by name
 * @param {State} state - The project state
 * @returns {object} The layer orders
 */
function layerOrders(state) {
    return Object.fromEntries(state.rootMapGroup.findExplodedMapLayers().map(layer => [layer.name, layer.layerOrder]));
}

/**
 * Exploded layer names of a layer tree item
 * @param {object} item - A layer tree item
 * @returns {string[]} The names
 */
function explodedNames(item) {
    const mapItem = item.mapItemState;
    if (mapItem.type === 'group') {
        return mapItem.findExplodedMapLayers().map(layer => layer.name);
    }
    const itemState = mapItem.itemState;
    return itemState.groupAsLayer ? itemState.findLayers().map(layer => layer.name) : [itemState.name];
}

/**
 * First group of the layer tree having at least `count` movable children of the given type
 * @param {TreeRootState} root  - The layer tree root
 * @param {number}        count - The minimum number of children
 * @param {string}        [type] - The type of the first child: 'layer' or 'group'
 * @returns {LayerTreeGroupState|undefined} The group
 */
function findGroup(root, count, type) {
    const groups = [root, ...root.findTreeLayersAndGroups().filter(item => item instanceof LayerTreeGroupState)];
    return groups.find(group => group.movableChildren.length >= count
        && (!type || group.movableChildren[0].type === type));
}

describe('Layers order', function () {

    it('Move a layer: layer tree, map, print and event', function () {
        const state = getState('montpellier');
        const root = state.layerTree;
        const group = findGroup(root, 3, 'layer');
        expect(group).to.not.be.undefined;

        const [first, second, third] = group.movableChildren;
        const ordersBefore = layerOrders(state);
        const printBefore = getPrintLayersParameters('map0', null, state.rootMapGroup);

        const treeEvents = [];
        root.addListener(evt => treeEvents.push(evt), 'layers.order.changed');
        const mapEvents = [];
        state.rootMapGroup.addListener(evt => mapEvents.push(evt), 'layers.order.changed');

        expect(root.layersOrderChanged).to.be.false;
        group.moveItem(first, 2);

        // Layer tree
        expect(childNames(group).slice(0, 3)).to.be.deep.equal([second.name, third.name, first.name]);
        // Map group follows the layer tree
        const mapNames = group.mapItemState.children.map(item => item.name);
        expect(mapNames.indexOf(first.name)).to.be.greaterThan(mapNames.indexOf(third.name));

        // The moved layer is drawn below the passed ones
        const orders = layerOrders(state);
        for (const passed of [second, third]) {
            for (const name of explodedNames(passed)) {
                for (const moved of explodedNames(first)) {
                    expect(orders[moved], `${moved} below ${name}`).to.be.greaterThan(orders[name]);
                }
            }
        }
        // Same set of orders: only exchanged
        expect(Object.values(orders).sort((a, b) => a - b)).to.be.deep.equal(Object.values(ordersBefore).sort((a, b) => a - b));

        // One event, on the map root and on the layer tree root
        expect(mapEvents).to.have.length(1);
        expect(mapEvents[0].name).to.be.eq(first.name);
        expect(mapEvents[0].group).to.be.eq(group.name);
        expect(treeEvents).to.have.length(1);
        expect(root.layersOrderChanged).to.be.true;

        // Print follows the order
        const printAfter = getPrintLayersParameters('map0', null, state.rootMapGroup);
        expect(printAfter['map0:LAYERS'].split(',').sort()).to.be.deep.equal(printBefore['map0:LAYERS'].split(',').sort());
    });

    it('Only the moved and passed layers change order', function () {
        const state = getState('montpellier');
        const group = findGroup(state.layerTree, 2);
        const [first, second] = group.movableChildren;
        const before = layerOrders(state);

        group.moveItem(second, 0);

        const after = layerOrders(state);
        const involved = explodedNames(first).concat(explodedNames(second));
        for (const name of Object.keys(before)) {
            if (!involved.includes(name)) {
                expect(after[name], name).to.be.eq(before[name]);
            }
        }
        for (const moved of explodedNames(second)) {
            for (const passed of explodedNames(first)) {
                expect(after[moved]).to.be.lessThan(after[passed]);
            }
        }
    });

    it('Move a group with its layers', function () {
        const state = getState('montpellier');
        const root = state.layerTree;
        const group = findGroup(root, 2, 'group');
        expect(group).to.not.be.undefined;
        const [movedGroup, other] = group.movableChildren;

        group.moveItem(movedGroup, 1);

        const orders = layerOrders(state);
        const movedLayers = explodedNames(movedGroup);
        expect(movedLayers.length).to.be.greaterThan(1);
        for (const moved of movedLayers) {
            for (const passed of explodedNames(other)) {
                expect(orders[moved]).to.be.greaterThan(orders[passed]);
            }
        }
        // the layer tree of the moved group is unchanged
        expect(movedGroup.findTreeLayers().map(layer => layer.name)).to.be.deep.equal(
            getState('montpellier').layerTree.findTreeLayersAndGroups()
                .find(item => item.name === movedGroup.name).findTreeLayers().map(layer => layer.name)
        );
    });

    it('Group as layer: the order of the group follows its layers', function () {
        const state = getState('cadastre-caen');
        const root = state.layerTree;
        const groupAsLayer = root.findTreeLayers().find(layer => layer.mapItemState.itemState.groupAsLayer);
        expect(groupAsLayer).to.not.be.undefined;
        const parent = groupAsLayer.parentGroup;
        const siblings = parent.movableChildren;
        const index = siblings.indexOf(groupAsLayer);
        const newIndex = index === 0 ? siblings.length - 1 : 0;

        parent.moveItem(groupAsLayer, newIndex);

        const itemState = groupAsLayer.mapItemState.itemState;
        const childOrders = itemState.findLayers().map(layer => layer.layerOrder);
        expect(groupAsLayer.mapItemState.layerOrder).to.be.eq(Math.min(...childOrders));
        // layer orders stay unique: they are the keys of the printed layers
        const orders = Object.values(layerOrders(state)).filter(order => order >= 0);
        expect(new Set(orders).size).to.be.eq(orders.length);
    });

    it('Layers hidden from the layer tree keep their order', function () {
        for (const project of ['display_in_legend', 'display-in-legend', 'montpellier']) {
            const state = getState(project);
            const root = state.layerTree;
            const hidden = state.rootMapGroup.findMapLayers().filter(layer => layer.displayInLayerTree === false);
            const before = Object.fromEntries(hidden.map(layer => [layer.name, layer.layerOrder]));
            for (const group of [root, ...root.findTreeLayersAndGroups().filter(item => item instanceof LayerTreeGroupState)]) {
                const children = group.movableChildren;
                if (children.length > 1) {
                    group.moveItem(children[0], children.length - 1);
                }
            }
            for (const layer of hidden) {
                expect(layer.layerOrder, `${project}: ${layer.name}`).to.be.eq(before[layer.name]);
            }
        }
    });

    it('No change, no event', function () {
        const state = getState('montpellier');
        const group = findGroup(state.layerTree, 2);
        const events = [];
        state.layerTree.addListener(evt => events.push(evt), 'layers.order.changed');
        group.moveItem(group.movableChildren[1], 1);
        expect(events).to.have.length(0);
        expect(state.layerTree.layersOrderChanged).to.be.false;
    });

    it('Invalid moves', function () {
        const state = getState('montpellier');
        const root = state.layerTree;
        const group = findGroup(root, 2);
        const [first] = group.movableChildren;
        const otherGroup = [root, ...root.findTreeLayersAndGroups().filter(item => item instanceof LayerTreeGroupState)]
            .find(g => g !== group && g.movableChildren.length && !g.movableChildren.includes(first));

        expect(() => group.moveItem('layer', 0)).to.throw(TypeError);
        expect(() => group.moveItem(first, 1.5)).to.throw(TypeError);
        expect(() => group.moveItem(first, '1')).to.throw(TypeError);
        expect(() => group.moveItem(first, -1)).to.throw(RangeError);
        expect(() => group.moveItem(first, group.movableChildren.length)).to.throw(RangeError);
        expect(() => otherGroup.moveItem(first, 0)).to.throw(RangeError);
        expect(() => state.rootMapGroup.moveChild('a', 'b')).to.throw(TypeError);

        const layer = state.rootMapGroup.findExplodedMapLayers()[0];
        expect(() => { layer.layerOrder = 1.5; }).to.throw(TypeError);
        expect(() => { layer.layerOrder = -1; }).to.throw(RangeError);
        expect(root.layersOrderChanged).to.be.false;
    });

    it('Reset the order of the project', function () {
        const state = getState('montpellier');
        const root = state.layerTree;
        const treeBefore = root.findTreeLayersAndGroups().map(item => item.name);
        const mapBefore = state.rootMapGroup.findMapLayersAndGroups().map(item => item.name);
        const ordersBefore = layerOrders(state);
        const printBefore = getPrintLayersParameters('map0', null, state.rootMapGroup);

        const group = findGroup(root, 3);
        group.moveItem(group.movableChildren[0], 2);
        const groupOfGroups = findGroup(root, 2, 'group');
        groupOfGroups.moveItem(groupOfGroups.movableChildren[0], 1);
        expect(root.layersOrderChanged).to.be.true;

        const events = [];
        root.addListener(evt => events.push(evt), 'layers.order.changed');
        root.resetLayersOrder();

        expect(events).to.have.length(1);
        expect(events[0].reset).to.be.true;
        expect(root.findTreeLayersAndGroups().map(item => item.name)).to.be.deep.equal(treeBefore);
        expect(state.rootMapGroup.findMapLayersAndGroups().map(item => item.name)).to.be.deep.equal(mapBefore);
        expect(layerOrders(state)).to.be.deep.equal(ordersBefore);
        expect(getPrintLayersParameters('map0', null, state.rootMapGroup)).to.be.deep.equal(printBefore);
        expect(root.layersOrderChanged).to.be.false;
    });

    it('Reset keeps the external groups added after the start', function () {
        const state = getState('montpellier');
        const root = state.layerTree;
        const group = findGroup(root, 2);
        group.moveItem(group.movableChildren[0], 1);

        state.rootMapGroup.createExternalGroup('external');
        expect(root.children[0].name).to.be.eq('external');
        expect(root.movableChildren.map(item => item.name)).to.not.include('external');

        root.resetLayersOrder();
        expect(root.children[0].name).to.be.eq('external');
        expect(state.rootMapGroup.children[0].name).to.be.eq('external');
        expect(root.layersOrderChanged).to.be.false;
    });
});
