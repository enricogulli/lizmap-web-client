/**
 * @module components/Treeview.js
 * @name Treeview
 * @copyright 2023 3Liz
 * @author BOISTEAULT Nicolas
 * @license MPL-2.0
 */

import { mainLizmap, mainEventDispatcher } from '../modules/Globals.js';
import { Utils } from '../modules/Utils.js';
import { MapLayerLoadStatus } from '../modules/state/MapLayer.js';
import { MEDIA_REGEX } from '../utils/Constants.js';

import { html, svg, render } from 'lit-html';

/** @import { LayerTreeItemState, LayerTreeGroupState } from '../modules/state/LayerTree.js' */

/**
 * Duration of the press on a layer or a group before dragging it, in milliseconds
 * @type {number}
 */
const DRAG_HOLD_DELAY = 300;

/**
 * Pointer moves tolerated before the end of the press, in pixels
 * @type {number}
 */
const DRAG_MOVE_TOLERANCE = 6;

const ARROW_UP_ICON = svg`<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 6.5 L5 3.5 L8 6.5"/></svg>`;
const ARROW_DOWN_ICON = svg`<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 L5 6.5 L8 3.5"/></svg>`;

/**
 * @class
 * @name Treeview
 * @augments HTMLElement
 */
export default class Treeview extends HTMLElement {
    constructor() {
        super();
        this._itemNameSelected;
        this._clickTimestamp;
        // Layers order edition
        this._reorder = false;
        this._press = null;
        this._drag = null;
        this._suppressClick = false;
    }

    connectedCallback() {

        this._onChange = () => {
            if (this._freeze) return;
            render(this._rootTemplate(mainLizmap.state.layerTree), this);
        };

        this._olLayerTemplate = (olLayer) =>
            html`
        <li data-testid="ol-${olLayer.name}">
            <div class="${olLayer.checked ? 'checked' : ''} ${olLayer.type}">
                <div class="loading ${olLayer.loadStatus === MapLayerLoadStatus.Loading ? 'spinner' : ''}"></div>
                <input type="checkbox" id="node-ol-${olLayer.name}" .checked=${olLayer.checked} @click=${() => olLayer.checked = !olLayer.checked} >
                <div class="node ${olLayer.isFiltered ? 'filtered' : ''}">
                    <img class="legend" src="${olLayer.icon}">
                    <label for="node-ol-${olLayer.name}">${olLayer.wmsTitle}</label>
                    <div class="layer-actions">
                    </div>
                </div>
            </div>
        </li>`

        this._extGroupTemplate = (extGroup) =>
            html`
        <li data-testid="ext-${extGroup.name}">
            <div class="expandable ${extGroup.expanded ? 'expanded' : ''}" @click=${() => extGroup.expanded = !extGroup.expanded}></div>
            <div class="${extGroup.checked ? 'checked' : ''} ${extGroup.type} group">
                <div class="node">
                    <label for="node-ext-${extGroup.name}">${extGroup.wmsTitle}</label>
                    <div class="layer-actions">
                    </div>
                </div>
            </div>
            <ul>
                ${extGroup.children.map(item => html`
                    ${this._olLayerTemplate(item)}
                `)}
            </ul>
        </li>`

        this._symbolImageTemplate = symbol =>
            html`
        <label class="symbol-title">
            <img class="legend" alt="${symbol.title}" src="${this._createGetMediaLink(symbol.url)}">
        </label>`

        this._symbolIconTemplate = symbol =>
            html`
        <label class="symbol-title">
            ${symbol.ruleKey
                ? html`<input type="checkbox" .checked=${symbol.checked} @click=${() => symbol.checked = !symbol.checked}>`
                : ''
            }
            <img class="legend" src="${symbol.icon}">
            ${symbol.title}
        </label>
        ${(symbol.childrenCount)
            ? html`
                    <ul class="symbols">
                        ${symbol.children.map(s => this._symbolTemplate(s))}
                    </ul>`
                : ''
        }
        `

        this._symbolTemplate = symbol =>
            html`
        <li class="symbol ${symbol.type}${this._isInScale(symbol) ? '' : ' not-in-scale'}${symbol.ruleKey && !symbol.checked ? ' not-visible' : ''}">
            ${(symbol.childrenCount)
                ? html`
                        <div class="expandable ${symbol.expanded ? 'expanded' : ''}" @click=${() => symbol.expanded = !symbol.expanded}></div>`
                    : ''
            }
            ${symbol.type === 'image' ? html`${this._symbolImageTemplate(symbol)}` : ''}
            ${symbol.type !== 'image' ? html`${this._symbolIconTemplate(symbol)}` : ''}
        </li>`

        this._layerTemplate = (layer, parent) =>
            html`
        <li data-testid="${layer.name}" class="${this._itemClass(layer, parent)}">
            ${layer.symbologyChildrenCount && layer.layerConfig.legendImageOption !== "disabled"
                ? html`<div class="expandable ${layer.expanded ? 'expanded' : ''}" @click=${() => layer.expanded = !layer.expanded}></div>`
                : ''
            }
            <div class="${layer.checked ? 'checked' : ''} ${layer.type} ${layer.name === this._itemNameSelected ? 'selected' : ''}"
                @pointerdown=${(evt) => this._pressItem(evt, layer, parent)}>
                <div class="loading ${layer.loadStatus === MapLayerLoadStatus.Loading ? 'spinner' : ''}"></div>
                <input type="checkbox"
                    class="${parent.mutuallyExclusive ? 'rounded-checkbox' : ''}"
                    id="node-${layer.name}"
                    .checked=${layer.checked}
                    @click=${(evt) => this._clickItem(evt,layer)}
                    @dblclick=${() =>this._dblclickItem(layer)}
                    >
                <div class="node ${layer.isFiltered ? 'filtered' : ''}">
                    <img class="legend" src="${layer.icon}">
                    <label for="node-${layer.name}" >${layer.layerConfig.title}</label>
                    <div class="layer-actions">
                        <a href="${this._createDocLink(layer.name)}" target="_blank" title="${lizDict['tree.button.link']}">
                            <i class="icon-share"></i>
                        </a>
                        ${layer.layerConfig.cached
                            ? html`
                                <a href="${this._createRemoveCacheLink(layer.name)}" target="_blank">
                                    <i class="icon-remove-sign" title="${lizDict['tree.button.removeCache']}" @click=${event => this._removeCache(event)}></i>
                                </a>`
                            : ''
                        }
                        ${this._reorder ? this._moveButtonsTemplate(layer, parent) : ''}
                        <i class="icon-info-sign" @click=${() => this.itemNameSelected = layer.name}></i>
                    </div>
                </div>
            </div>
            ${(layer.symbologyChildrenCount && layer.layerConfig.legendImageOption !== "disabled")
                ? html`
                    <ul class="symbols">
                        ${layer.symbologyChildren.map(symbol => this._symbolTemplate(symbol))}
                    </ul>`
                : ''
            }
        </li>`

        this._groupTemplate = (group, parent) =>
            html`
        <li data-testid="${group.name}" class="${this._itemClass(group, parent)}">
            <div class="expandable ${group.expanded ? 'expanded' : ''}" @click=${() => group.expanded = !group.expanded}></div>
            <div class="${group.checked ? 'checked' : ''} ${group.type} ${group.name === this._itemNameSelected ? 'selected' : ''}"
                @pointerdown=${(evt) => this._pressItem(evt, group, parent)}>
                ${mainLizmap.initialConfig.options.hideGroupCheckbox
                    ? ''
                    : html`<input type="checkbox" class="${parent.mutuallyExclusive ? 'rounded-checkbox' : ''}"
                      id="node-${group.name}"
                      .checked=${group.checked}
                      @click=${(evt) => this._clickItem(evt, group)}
                      @dblclick=${() => this._dblclickItem(group)} >`
                }
                <div class="node ${group.isFiltered ? 'filtered' : ''}">
                    ${mainLizmap.initialConfig.options.hideGroupCheckbox
                        ? html`<label for="node-${group.name}" >${group.layerConfig.title}</label>`
                        : html`<label
                          for="node-${group.name}"
                          @dblclick=${() => this._dblclickItem(group)} } >${group.layerConfig.title}</label>`
                    }
                    <div class="layer-actions">
                        <a href="${this._createDocLink(group.name)}" target="_blank" title="${lizDict['tree.button.link']}">
                            <i class="icon-share"></i>
                        </a>
                        ${group.layerConfig.cached
                            ? html`
                                <a href="${this._createRemoveCacheLink(group.name)}" target="_blank">
                                    <i class="icon-remove-sign" title="${lizDict['tree.button.removeCache']}" @click=${event => this._removeCache(event)}></i>
                                </a>`
                            : ''
                        }
                        ${this._reorder ? this._moveButtonsTemplate(group, parent) : ''}
                        <i class="icon-info-sign" @click=${() => this.itemNameSelected = group.name}></i>
                    </div>
                </div>
            </div>
            <ul>
                ${group.children.map(item => html`
                    ${item.type === 'group' ? html`${this._groupTemplate(item, group)}` : ''}
                    ${item.type === 'layer' ? html`${this._layerTemplate(item, group)}` : ''}
                `)}
            </ul>
        </li>`

        this._moveButtonsTemplate = (item, parent) => {
            const index = parent.movableChildren.indexOf(item);
            const lastIndex = parent.movableChildren.length - 1;
            return html`
            <button type="button" class="layer-move layer-move-up"
                title="${lizDict['tree.button.moveUp']}" aria-label="${lizDict['tree.button.moveUp']}"
                ?disabled=${index <= 0}
                @click=${(evt) => this._clickMove(evt, item, parent, index - 1)}>${ARROW_UP_ICON}</button>
            <button type="button" class="layer-move layer-move-down"
                title="${lizDict['tree.button.moveDown']}" aria-label="${lizDict['tree.button.moveDown']}"
                ?disabled=${index < 0 || index >= lastIndex}
                @click=${(evt) => this._clickMove(evt, item, parent, index + 1)}>${ARROW_DOWN_ICON}</button>`;
        };

        this._rootTemplate = layerTreeRoot =>
            html`
        <ul>
            ${layerTreeRoot.children.map(item => html`
                ${item.type === 'group' ? html`${this._groupTemplate(item, layerTreeRoot)}` : ''}
                ${item.type === 'layer' ? html`${this._layerTemplate(item, layerTreeRoot)}` : ''}
                ${item.type === 'ext-group' && item.childrenCount ? html`${this._extGroupTemplate(item)}` : ''}
            `)}
        </ul>`;

        render(this._rootTemplate(mainLizmap.state.layerTree), this);

        mainLizmap.state.layerTree.addListener(
            this._onChange,
            [
                'layer.load.status.changed', 'layer.visibility.changed', 'group.visibility.changed', 'layer.style.changed',
                'layer.symbology.changed', 'layer.filter.changed', 'layer.expanded.changed', 'group.expanded.changed',
                'layer.symbol.expanded.changed', 'ol-layer.added', 'ext-group.expanded.changed', 'ol-layer.removed', 'ext-group.removed',
                'layer.visibility.changed', 'ol-layer.visibility.changed', 'ext-group.visibility.changed',
                'ol-layer.wmsTitle.changed', 'ol-layer.icon.changed', 'ext-group.wmsTitle.changed',
                'layers.order.changed',
            ]
        );

        mainEventDispatcher.addListener(
            this._onChange, ['resolution.changed']
        );

        this._initReorder();

        // layertree has been created, fire corresponding event
        mainLizmap.lizmap3.events.triggerEvent('treecreated');
    }

    disconnectedCallback() {
        mainLizmap.state.layerTree.removeListener(
            this._onChange,
            [
                'ext-group.expanded.changed',
                'ext-group.visibility.changed',
                'group.expanded.changed',
                'group.visibility.changed',
                'layer.expanded.changed',
                'layer.filter.changed',
                'layer.load.status.changed',
                'layer.style.changed',
                'layer.symbol.expanded.changed',
                'layer.symbology.changed',
                'layer.visibility.changed',
                'ol-layer.visibility.changed',
                'layers.order.changed',
            ]
        );

        this._cancelDrag();
        document.removeEventListener('keydown', this._onKeyDown);

        mainEventDispatcher.removeListener(
            this._onChange, ['resolution.changed']
        );
    }

    /**
     * Wire the buttons of the layers panel and the pointer events used to change the layers order
     */
    _initReorder() {
        this._reorderButton = document.getElementById('layers-reorder');
        this._resetButton = document.getElementById('layers-reorder-reset');
        this._reorderButton?.addEventListener('click', () => this._setReorder(!this._reorder));
        this._resetButton?.addEventListener('click', () => mainLizmap.state.layerTree.resetLayersOrder());
        mainLizmap.state.layerTree.addListener(() => this._updateResetButton(), 'layers.order.changed');

        this.addEventListener('pointermove', evt => this._movePointer(evt));
        this.addEventListener('pointerup', evt => this._releasePointer(evt));
        this.addEventListener('pointercancel', evt => this._releasePointer(evt));
        // no native drag of the legend images while ordering
        this.addEventListener('dragstart', evt => {
            if (this._reorder) evt.preventDefault();
        });
        // the click ending a drag must not check or uncheck the layer
        this.addEventListener('click', evt => {
            if (this._suppressClick) {
                this._suppressClick = false;
                evt.preventDefault();
                evt.stopPropagation();
            }
        }, true);
        this._onKeyDown = evt => {
            if (evt.key === 'Escape' && this._drag) {
                this._cancelDrag();
            }
        };
        document.addEventListener('keydown', this._onKeyDown);
    }

    /**
     * Activate or deactivate the layers order edition
     * @param {boolean} active - Edition activated
     */
    _setReorder(active) {
        this._reorder = active;
        this.classList.toggle('reorder', active);
        if (this._reorderButton) {
            this._reorderButton.classList.toggle('active', active);
            this._reorderButton.setAttribute('aria-pressed', String(active));
        }
        if (this._resetButton) {
            this._resetButton.hidden = !active;
        }
        this._updateResetButton();
        if (!active) {
            this._cancelDrag();
        }
        this._onChange();
    }

    /**
     * The reset button is enabled only if the layers order has been changed
     */
    _updateResetButton() {
        if (this._resetButton) {
            this._resetButton.disabled = !mainLizmap.state.layerTree.layersOrderChanged;
        }
    }

    /**
     * Move a layer or a group with the arrow buttons
     * @param {Event}                evt    - The click event
     * @param {LayerTreeItemState}   item   - The layer or the group
     * @param {LayerTreeGroupState}  parent - Its group
     * @param {number}               index  - The new position
     */
    _clickMove(evt, item, parent, index) {
        evt.stopPropagation();
        const keyboard = evt.detail === 0;
        parent.moveItem(item, index);
        // with the keyboard, keep the focus on the moved item: same button,
        // or the other one when it reached the top or the bottom
        if (keyboard) {
            const up = evt.currentTarget.classList.contains('layer-move-up');
            requestAnimationFrame(() => {
                const actions = this._itemElement(item.name)?.querySelector(':scope > div:not(.expandable) .layer-actions');
                const same = actions?.querySelector(up ? '.layer-move-up' : '.layer-move-down');
                const other = actions?.querySelector(up ? '.layer-move-down' : '.layer-move-up');
                (same && !same.disabled ? same : other)?.focus();
            });
        }
    }

    /**
     * Classes of the list element of a layer or a group
     * @param {LayerTreeItemState}  item   - The layer or the group
     * @param {LayerTreeGroupState} parent - Its group
     * @returns {string} The classes
     */
    _itemClass(item, parent) {
        return [this._isVisible(item) ? '' : 'not-visible', this._dragClass(item, parent)]
            .filter(Boolean).join(' ');
    }

    /**
     * Classes of a layer or a group while a layer or a group is dragged
     * @param {LayerTreeItemState}  item   - The layer or the group
     * @param {LayerTreeGroupState} parent - Its group
     * @returns {string} The classes
     */
    _dragClass(item, parent) {
        const drag = this._drag;
        if (!drag || drag.parent !== parent) {
            return '';
        }
        if (item === drag.item) {
            return 'reorder-dragged';
        }
        const index = drag.others.indexOf(item);
        if (index === drag.index) {
            return 'reorder-drop-before';
        }
        if (drag.index === drag.others.length && index === drag.others.length - 1) {
            return 'reorder-drop-after';
        }
        return '';
    }

    /**
     * The list element of a layer or a group
     * @param {string} name - The layer or group name
     * @returns {?HTMLElement} The list element
     */
    _itemElement(name) {
        return [...this.querySelectorAll('li[data-testid]')].find(li => li.dataset.testid === name) || null;
    }

    /**
     * Start of a press on a layer or a group: it is dragged after a long press
     * @param {Event}               evt    - The pointer event
     * @param {LayerTreeItemState}  item   - The layer or the group
     * @param {LayerTreeGroupState} parent - Its group
     */
    _pressItem(evt, item, parent) {
        if (!this._reorder || evt.button !== 0) {
            return;
        }
        // not from the checkbox, the buttons, the icons or the expander
        if (evt.target.closest('input, button, a, .layer-actions, .expandable')) {
            return;
        }
        this._cancelDrag();
        const row = evt.currentTarget;
        row.classList.add('reorder-pressed');
        this._press = {
            item, parent, row,
            x: evt.clientX,
            y: evt.clientY,
            pointerId: evt.pointerId,
            timer: setTimeout(() => this._startDrag(), DRAG_HOLD_DELAY),
        };
    }

    /**
     * Long press done: the layer or the group follows the pointer
     */
    _startDrag() {
        const press = this._press;
        if (!press) {
            return;
        }
        this._press = null;
        press.row.classList.remove('reorder-pressed');

        // Copy of the layer or the group following the pointer
        const rect = press.row.getBoundingClientRect();
        const ghost = document.createElement('div');
        ghost.className = 'lizmap-treeview-reorder-ghost';
        const icon = press.row.querySelector('.node > img.legend');
        if (icon) {
            ghost.appendChild(icon.cloneNode(true));
        }
        const label = document.createElement('span');
        label.textContent = press.row.querySelector('.node > label')?.textContent.trim() || press.item.name;
        ghost.appendChild(label);
        ghost.style.width = rect.width + 'px';
        ghost.style.height = rect.height + 'px';
        document.body.appendChild(ghost);

        const siblings = press.parent.movableChildren;
        this._drag = {
            item: press.item,
            parent: press.parent,
            from: siblings.indexOf(press.item),
            index: siblings.indexOf(press.item),
            others: siblings.filter(sibling => sibling !== press.item),
            ghost,
            dx: press.x - rect.left,
            dy: press.y - rect.top,
            x: press.x,
            y: press.y,
            scroller: this._scrollParent(),
            raf: 0,
        };
        this.style.setProperty('--reorder-gap', Math.round(rect.height) + 'px');
        this.classList.add('reorder-dragging');
        document.body.classList.add('lizmap-treeview-reorder-dragging');
        window.getSelection()?.removeAllRanges();
        try {
            this.setPointerCapture(press.pointerId);
        } catch {
            // the pointer may already be released
        }
        this._onChange();
        this._updateDrag();
        this._autoScroll();
    }

    /**
     * The pointer moves: follow it while dragging, or cancel the press
     * @param {Event} evt - The pointer event
     */
    _movePointer(evt) {
        if (this._press) {
            if (Math.hypot(evt.clientX - this._press.x, evt.clientY - this._press.y) > DRAG_MOVE_TOLERANCE) {
                this._cancelDrag();
            }
            return;
        }
        if (!this._drag) {
            return;
        }
        evt.preventDefault();
        this._drag.x = evt.clientX;
        this._drag.y = evt.clientY;
        this._updateDrag();
    }

    /**
     * Move the copy of the dragged item and compute where it would be dropped
     */
    _updateDrag() {
        const drag = this._drag;
        if (!drag) {
            return;
        }
        drag.ghost.style.left = (drag.x - drag.dx) + 'px';
        drag.ghost.style.top = (drag.y - drag.dy) + 'px';

        // the space shown for the drop is not part of the measured blocks
        const gap = parseFloat(getComputedStyle(this).getPropertyValue('--reorder-gap')) || 0;
        let index = 0;
        for (const other of drag.others) {
            const li = this._itemElement(other.name);
            if (!li) continue;
            const row = li.querySelector(':scope > div:not(.expandable)') || li;
            const top = row.getBoundingClientRect().top;
            let bottom = li.getBoundingClientRect().bottom;
            if (li.classList.contains('reorder-drop-after')) {
                bottom -= gap;
            }
            if (drag.y > (top + bottom) / 2) {
                index++;
            }
        }
        if (index !== drag.index) {
            drag.index = index;
            this._onChange();
        }
    }

    /**
     * Scroll the layers panel while the pointer is near its top or bottom
     */
    _autoScroll() {
        const drag = this._drag;
        if (!drag) {
            return;
        }
        if (drag.scroller) {
            const rect = drag.scroller.getBoundingClientRect();
            let delta = 0;
            if (drag.y < rect.top + 30) {
                delta = -10;
            } else if (drag.y > rect.bottom - 30) {
                delta = 10;
            }
            if (delta) {
                drag.scroller.scrollTop += delta;
                this._updateDrag();
            }
        }
        drag.raf = requestAnimationFrame(() => this._autoScroll());
    }

    /**
     * The first scrollable parent of the layer tree
     * @returns {?HTMLElement} The scrollable element
     */
    _scrollParent() {
        for (let el = this.parentElement; el; el = el.parentElement) {
            const overflowY = getComputedStyle(el).overflowY;
            if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
                return el;
            }
        }
        return null;
    }

    /**
     * End of the press or of the drag: move the dragged item
     * @param {Event} evt - The pointer event
     */
    _releasePointer(evt) {
        if (this._press) {
            // a simple click
            this._cancelDrag();
            return;
        }
        const drag = this._drag;
        if (!drag) {
            return;
        }
        this._cancelDrag();
        this._suppressClick = true;
        setTimeout(() => { this._suppressClick = false; }, 0);
        if (evt.type === 'pointerup' && drag.index !== drag.from) {
            drag.parent.moveItem(drag.item, drag.index);
        }
    }

    /**
     * Cancel the press or the drag in progress
     */
    _cancelDrag() {
        if (this._press) {
            clearTimeout(this._press.timer);
            this._press.row.classList.remove('reorder-pressed');
            this._press = null;
        }
        if (this._drag) {
            cancelAnimationFrame(this._drag.raf);
            this._drag.ghost.remove();
            this._drag = null;
            this.classList.remove('reorder-dragging');
            document.body.classList.remove('lizmap-treeview-reorder-dragging');
            this._onChange();
        }
    }

    set itemNameSelected(itemName) {
        const oldItemnameSelected = this._itemNameSelected;
        if (itemName === undefined && this._itemNameSelected !== undefined) {
            itemName = ''+this._itemNameSelected;
            this._itemNameSelected = undefined;
        } else if (this._itemNameSelected === itemName) {
            this._itemNameSelected = undefined;
        } else {
            this._itemNameSelected = itemName;
        }

        if (itemName !== undefined) {
            lizMap.events.triggerEvent("lizmapswitcheritemselected",
                { 'name': itemName, 'selected': this._itemNameSelected !== undefined }
            );
        }

        if (oldItemnameSelected !== this._itemNameSelected) {
            this._onChange();
        }
    }

    _isVisible(item) {
        if (item.type === 'group') {
            return item.visibility;
        }
        const metersPerUnit = mainLizmap.map.getView().getProjection().getMetersPerUnit();
        const scale = Utils.getScaleFromResolution(mainLizmap.map.getView().getResolution(), metersPerUnit);
        const visibility = item.isVisible(scale);
        return visibility;
    }

    _isInScale(symbol) {
        if (symbol.minScaleDenominator !== undefined && symbol.maxScaleDenominator !== undefined
            && symbol.maxScaleDenominator > symbol.minScaleDenominator){
            const metersPerUnit = mainLizmap.map.getView().getProjection().getMetersPerUnit();
            const scale = Utils.getScaleFromResolution(mainLizmap.map.getView().getResolution(), metersPerUnit);
            return symbol.minScaleDenominator < scale
            && scale < symbol.maxScaleDenominator;
        }
        return true;
    }

    _clickItem(evt, item) {
        // Freeze or dblclick received
        if (this._freeze || evt.detail > 1) {
            // Force input element to keep checked status
            evt.currentTarget.checked = item.checked;
            return false;
        }

        // It is much more end2end test purpose
        // a playwright dblclick is 2 clicks with detail 0
        // and the dblclick which is a click with detail 2
        if (this._clickTimestamp && evt.timeStamp - this._clickTimestamp < 1) {
            // Force input element to keep checked status
            evt.currentTarget.checked = item.checked;
            return false;
        }
        this._clickTimestamp = evt.timeStamp;

        item.checked = !item.checked;
        return false;
    }

    _dblclickItem(item) {
        if (this._freeze) {
            return false;
        }

        this._freeze = true;
        item.propagateCheckedState(item.checked);
        this._freeze = false;
        this._onChange();
        return false;
    }

    _createGetMediaLink(path) {
        let url;
        // Test if the path is internal
        if (MEDIA_REGEX.test(path)) {
            const mediaLink = globalThis['lizUrls'].media + '?' + new URLSearchParams(globalThis['lizUrls'].params);
            url = mediaLink + '&path=/' + path;
        } else {
            url = path;
        }
        return url;
    }

    _createDocLink(layerName) {
        let url = lizMap.config.layers?.[layerName]?.link;
        return this._createGetMediaLink(url);
    }

    _createRemoveCacheLink(layerName) {
        if(!globalThis['lizUrls'].removeCache){
            return;
        }
        const removeCacheServerUrl = globalThis['lizUrls'].removeCache + '?' + new URLSearchParams(globalThis['lizUrls'].params);
        return removeCacheServerUrl + '&layer=' + layerName;
    }

    _removeCache(event) {
        if (! confirm(lizDict['tree.button.removeCache.confirmation'])){
            event.preventDefault();
        }
    }
}
