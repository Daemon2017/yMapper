function includeToSet(lat, lng, target) {
    const isA = (target === 'A');
    const targetSet = isA ? includedToSetACentroids : includedToSetBCentroids;
    const color = isA ? 'green' : 'blue';
    const label = `Included to set ${target}.`;
    const size = parseInt(document.getElementById(GRID_SIZE_SELECT_ELEMENT_ID).value);
    const h3Index = h3.latLngToCell(lat, lng, size);
    const existingIndex = targetSet.findIndex(c => c.h3Index === h3Index);
    if (existingIndex !== -1) {
        const entry = targetSet[existingIndex];
        setsGroup.removeLayer(entry.polygon);
        targetSet.splice(existingIndex, 1);
    } else {
        if (targetSet.length >= 150) {
            const oldestEntry = targetSet.shift();
            setsGroup.removeLayer(oldestEntry.polygon);
        }
        const polygon = drawSingleHex(setsGroup, h3Index, color, label);
        targetSet.push({
            h3Index: h3Index,
            polygon: polygon
        });
    }
}

function clearHexagons() {
    colorBoxesNumber = 0;
    uncheckedSnpsList = [];
    document.getElementById(BOXES_ELEMENT_ID).innerHTML = '';
    hexagonsGroup.clearLayers();
}

function clearSets() {
    isIncludeToSetAMode = false;
    isIncludeToSetBMode = false;
    includedToSetACentroids = [];
    includedToSetBCentroids = [];
    map.getContainer().style.cursor = '';
    setsGroup.clearLayers();
}

function clearPoints() {
    pointsGroup.clearLayers();
}

function updateUrlParams(currentAction) {
    const params = new URLSearchParams();
    params.set('ui', isUiVisible ? '1' : '0');
    params.set('conf', document.getElementById(DATASOURCE_SELECT_ELEMENT_ID).value);
    if (map) {
        const center = map.getCenter();
        params.set('lat', center.lat.toFixed(4));
        params.set('lng', center.lng.toFixed(4));
        params.set('z', map.getZoom());
    }
    params.set('grid', document.getElementById(GRID_SIZE_SELECT_ELEMENT_ID).value);
    params.set('group', document.getElementById(GLOBAL_GROUP_SELECT_ELEMENT_ID).value);
    let action = currentAction || lastAction;
    if (!action) {
        const activeTab = document.querySelector('.tab-btn.active');
        if (activeTab) {
            if (activeTab.getAttribute('onclick').includes('macro-view')) action = 'Max';
            else if (activeTab.getAttribute('onclick').includes('geo-search')) action = 'Filtering';
            else action = 'Geography';
        }
    }
    if (action) {
        params.set('action', action);
        if (['Geography', 'Dispersion', 'Depth', 'Homeland', 'Correlation'].includes(action)) {
            params.set('snp', document.getElementById(SEARCH_FORM_ELEMENT_ID).value);
            if (action === 'Correlation') {
                params.set('sStart', document.getElementById('searchStartForm').value);
                params.set('sEnd', document.getElementById('searchEndForm').value);
            }
            if (action === 'Homeland') {
                const statsEl = document.getElementById(STATS_CHECKBOX_ELEMENT_ID);
                if (statsEl) {
                    params.set('stats', statsEl.checked ? '1' : '0');
                }
            }
        }
        else if (action === 'Max') {
            params.set('macroSnp', document.getElementById(MACRO_SEARCH_FILTERING_FORM_ELEMENT_ID).value);
            params.set('macroStart', document.getElementById(MACRO_START_FORM_ELEMENT_ID).value);
            params.set('macroEnd', document.getElementById(MACRO_END_FORM_ELEMENT_ID).value);
        }
        else if (action === 'Filtering') {
            params.set('filterSnp', document.getElementById(SEARCH_FILTERING_FORM_ELEMENT_ID).value);
            params.set('fStart', document.getElementById(START_FORM_ELEMENT_ID).value);
            params.set('fEnd', document.getElementById(END_FORM_ELEMENT_ID).value);
            params.set('modeSelect', document.getElementById('filteringModeSelect').value);
            params.set('excludeSnp', document.getElementById(SEARCH_FILTERING_EXCLUDE_FORM_ELEMENT_ID).value);
        }
    }
    window.location.hash = params.toString();
}

function restoreParamsFromUrl() {
    const hash = window.location.hash.substring(1);
    if (!hash) return null;
    const params = new URLSearchParams(hash);
    const setVal = (id, key) => {
        const el = document.getElementById(id);
        if (el && params.has(key)) el.value = params.get(key);
    };
    const setCheck = (id, key) => {
        const el = document.getElementById(id);
        if (el && params.has(key)) el.checked = params.get(key) === '1';
    };
    setVal(GRID_SIZE_SELECT_ELEMENT_ID, 'grid');
    setVal(DATASOURCE_SELECT_ELEMENT_ID, 'conf');
    const groupParam = params.get('group');
    const groupEl = document.getElementById(GLOBAL_GROUP_SELECT_ELEMENT_ID);
    if (groupEl && groupParam) {
        if (groupParam === '1') groupEl.value = 'grouped';
        else if (groupParam === '0') groupEl.value = 'combined';
        else groupEl.value = groupParam;
    }
    const action = params.get('action');
    if (action) {
        if (['Geography', 'Dispersion', 'Depth', 'Homeland', 'Correlation'].includes(action)) {
            setVal(SEARCH_FORM_ELEMENT_ID, 'snp');
            setVal('searchStartForm', 'sStart');
            setVal('searchEndForm', 'sEnd');
            setCheck(STATS_CHECKBOX_ELEMENT_ID, 'stats');
        }
        else if (action === 'Max') {
            setVal(MACRO_SEARCH_FILTERING_FORM_ELEMENT_ID, 'macroSnp');
            setVal(MACRO_START_FORM_ELEMENT_ID, 'macroStart');
            setVal(MACRO_END_FORM_ELEMENT_ID, 'macroEnd');
        }
        else if (action === 'Filtering') {
            setVal(SEARCH_FILTERING_FORM_ELEMENT_ID, 'filterSnp');
            setVal(START_FORM_ELEMENT_ID, 'fStart');
            setVal(END_FORM_ELEMENT_ID, 'fEnd');
            setVal('filteringModeSelect', 'modeSelect');
            setVal(SEARCH_FILTERING_EXCLUDE_FORM_ELEMENT_ID, 'excludeSnp');
        }
    }
    const uiParam = params.get('ui');
    return {
        lat: params.has('lat') ? parseFloat(params.get('lat')) : null,
        lng: params.has('lng') ? parseFloat(params.get('lng')) : null,
        zoom: params.has('z') ? parseInt(params.get('z')) : null,
        action: action,
        hideUi: uiParam === '0'
    };
}