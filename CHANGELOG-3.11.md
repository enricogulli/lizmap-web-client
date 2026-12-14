# Changelog Lizmap 3.11

<!--
Format from https://keepachangelog.com/en/1.0.0/
added, fixed, changed, removed, deprecated, security
with some extra keywords: backend, tests, test, translation, funders, important
-->

## Unreleased

### Funders

### Important

### Breaking changes

* **Panels**: they are now opened and closed by `lizMap.mainLizmap.docks`, check your **modules and JavaScript scripts**
  if they change the menu items of the panels themselves (`active` class, links without a `data-dockid` attribute)

### Added

* Edition - Support QGIS dynamic default-value expressions in edit forms, including geometry-based (`$x`, `$y`, `$area`, `$length`, `$geometry`) and field-referencing expressions (e.g. `"firstname" || ' ' || "lastname"`). Defaults are re-evaluated when the geometry is drawn/edited and when a referenced field changes, honoring QGIS's `applyOnUpdate` flag.
* **Panels**: choose the panel opened at startup in the left, mini, right and bottom panels, or keep them closed
* **JavaScript**: new `lizMap.mainLizmap.docks` API to open and close the panels from a script,
  and `lizMap.mainLizmap.state.docks` to know their state and listen to their events
* **Layer tree**: change the layers order from the layer tree, with arrows or by dragging a layer or a group
  after a long press. The map, the print and the popups follow the new order, and the order of the project
  can be restored
* **JavaScript**: new `moveItem` method of the layer tree groups, `resetLayersOrder` of
  `lizMap.mainLizmap.state.layerTree` and `layers.order.changed` event

### Changed

* **Embedded map**: only one panel is opened at a time, and the permalink panel closes after opening the full map
* **Bottom panel**: its close button also deactivates the tool of the panel, like Panoramax

### Backend
