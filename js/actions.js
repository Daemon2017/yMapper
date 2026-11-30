async function main() {
    const controls = document.querySelectorAll("button:not(.ignore-disabling), input, select");
    controls.forEach(el => el.disabled = true);
    document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = BUSY_STATE_TEXT;

    const savedSettings = restoreParamsFromUrl();
    if (savedSettings && savedSettings.hideUi) {
        toggleUI(false);
    }
    let lat = (savedSettings && savedSettings.lat) ? savedSettings.lat : 53.2582;
    let lng = (savedSettings && savedSettings.lng) ? savedSettings.lng : 34.2850;
    let zoom = (savedSettings && savedSettings.zoom) ? savedSettings.zoom : 4;

    let baseLayer = L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            attribution: 'Map data &copy; <a href="https://openstreetmap.org">OpenStreetMap</a> contributors, <a href="https://creativecommons.org/licenses/by-sa/2.0/">CC-BY-SA</a>, Imagery © <a href="https://cloudmade.com">CloudMade</a>',
            maxZoom: 12,
        }
    );
    map = new L.Map("mapLayer", {
        center: new L.LatLng(lat, lng),
        zoom: zoom,
        layers: [baseLayer],
        preferCanvas: true
    });
    hexagonsGroup.addTo(map);
    setsGroup.addTo(map);
    pointsGroup.addTo(map);
    map.addEventListener("moveend", getLatLng);
    map.addEventListener("moveend", () => updateUrlParams());
    map.addEventListener("zoomend", () => updateUrlParams());
    map.on('click', function(e) {
        if (isIncludeToSetAMode) {
            includeToSet(e.latlng.lat, e.latlng.lng, 'A');
        } else if (isIncludeToSetBMode) {
            includeToSet(e.latlng.lat, e.latlng.lng, 'B');
        }
    });

    L.Control.FileLayerLoad.LABEL = '<img class="icon" src="./img/folder.svg" alt="file icon"/>';
    let lflControl = L.Control.fileLayerLoad({
        fitBounds: true,
        layer: L.geoJson,
        layerOptions: {
            style: {
                color: 'red',
                fillOpacity: 0.1
            }
        },
    });
    lflControl.addTo(map);

    try {
        const snps = await getDbSnpsList();
        attachDropDownPrompt(snps, SEARCH_FORM_ELEMENT_ID, true);
        attachDropDownPrompt(snps, MACRO_SEARCH_FILTERING_FORM_ELEMENT_ID, true);
        attachDropDownPrompt(snps, SEARCH_FILTERING_FORM_ELEMENT_ID, true);
        attachDropDownPrompt(snps, SEARCH_FILTERING_EXCLUDE_FORM_ELEMENT_ID, true);
        document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = OK_STATE_TEXT;
        if (savedSettings && savedSettings.action) {
            let targetMode = 'snp-search';
            if (savedSettings.action === 'Max') {
                targetMode = 'macro-view';
            } else if (savedSettings.action === 'Filtering') {
                targetMode = 'geo-search';
            }
            document.querySelectorAll('.mode-block').forEach(block => block.style.setProperty('display', 'none', 'important'));
            const activeBlock = document.getElementById(`block-${targetMode}`);
            if (activeBlock) activeBlock.style.removeProperty('display');
            document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
            const clickedBtn = Array.from(document.querySelectorAll('.tab-btn')).find(btn =>
                btn.getAttribute('onclick') && btn.getAttribute('onclick').includes(targetMode)
            );
            if (clickedBtn) clickedBtn.classList.add('active');
            controls.forEach(el => el.disabled = false);
            await show(savedSettings.action);
            return;
        }
    } catch (error) {
        document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = SERVER_ERROR_TEXT;
    } finally {
        controls.forEach(el => el.disabled = false);
    }
}

async function show(action) {
    if (document.getElementById(STATE_LABEL_ELEMENT_ID).innerText === BUSY_STATE_TEXT) {
        return;
    }

    const controls = document.querySelectorAll("button:not(.ignore-disabling), input, select");
    controls.forEach(el => el.disabled = true);

    document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = BUSY_STATE_TEXT;

    try {
        isIncludeToSetAMode = false;
        isIncludeToSetBMode = false;
        map.getContainer().style.cursor = '';
        uncheckedSnpsList = [];

        const searchForm = document.getElementById(SEARCH_FORM_ELEMENT_ID);
        searchForm.value = searchForm.value.trim();
        const snp = searchForm.value;
        const size = document.getElementById(GRID_SIZE_SELECT_ELEMENT_ID).value;
        const isConfirmed = document.getElementById(DATASOURCE_SELECT_ELEMENT_ID).value;
        const groupMode = document.getElementById(GLOBAL_GROUP_SELECT_ELEMENT_ID).value;
        let isGrouped = (groupMode === 'grouped');
        if (action === 'Geography') {
            isGrouped = false;
            dataList = await getCentroidsGeography(snp, size, isConfirmed);
        } else if (action === 'Dispersion') {
            dataList = await getCentroidsDispersion(snp, size, groupMode, isConfirmed);
        } else if (action === 'Depth') {
            isGrouped = true;
            dataList = await getCentroidsDepth(snp, size, isConfirmed);
        } else if (action === 'Filtering') {
            const start = document.getElementById(START_FORM_ELEMENT_ID).value;
            const end = document.getElementById(END_FORM_ELEMENT_ID).value;
            const includeSnps = document.getElementById(SEARCH_FILTERING_FORM_ELEMENT_ID).value.trim();
            const excludeSnps = document.getElementById(SEARCH_FILTERING_EXCLUDE_FORM_ELEMENT_ID).value.trim();
            dataList = await getCentroidsFiltering(start, end, size, groupMode, includeSnps, excludeSnps, isConfirmed);
        } else if (action === 'Homeland') {
            isGrouped = true;
            const useStats = document.getElementById(STATS_CHECKBOX_ELEMENT_ID)?.checked || false;
            dataList = await getCentroidsHomeland(snp, size, isConfirmed, useStats);
        } else if (action === 'Max') {
            const start = document.getElementById(MACRO_START_FORM_ELEMENT_ID).value;
            const end = document.getElementById(MACRO_END_FORM_ELEMENT_ID).value;
            const includeSnps = document.getElementById(MACRO_SEARCH_FILTERING_FORM_ELEMENT_ID).value.trim();
            dataList = await getCentroidsMax(start, end, size, groupMode, includeSnps, isConfirmed);
        } else if (action === 'Correlation') {
            const start = document.getElementById("searchStartForm").value;
            const end = document.getElementById("searchEndForm").value;
            dataList = await getCentroidsCorrelation(snp, size, start, end, groupMode, isConfirmed);
        }
        const caption = isGrouped ? 'level' : 'snps';
        drawLayers(dataList, action, caption, isGrouped);
        document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = OK_STATE_TEXT;
        lastAction = action;
        updateUrlParams(action);
    } catch (error) {
        document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = SERVER_ERROR_TEXT;
    } finally {
        controls.forEach(el => el.disabled = false);
    }
}

function clearAll() {
    document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = BUSY_STATE_TEXT;
    clearHexagons();
    clearSets();
    clearPoints();
    const activeTab = document.querySelector('.tab-btn.active');
    if (activeTab) {
        if (activeTab.getAttribute('onclick').includes('macro-view')) lastAction = 'Max';
        else if (activeTab.getAttribute('onclick').includes('geo-search')) lastAction = 'Filtering';
        else lastAction = 'Geography';
    }
    updateUrlParams(lastAction);
    document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = OK_STATE_TEXT;
}

function setLatLng() {
    document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = BUSY_STATE_TEXT;
    let lat = Number(document.getElementById(LAT_FORM_ELEMENT_ID).value);
    let lng = Number(document.getElementById(LNG_FORM_ELEMENT_ID).value);
    if (isNaN(lat) || isNaN(lng)) {
        document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = BOTH_LAT_AND_LNG_MUST_BE_A_NUMBER_ERROR_TEXT;
    }
    map.panTo(new L.LatLng(lat, lng));
    document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = OK_STATE_TEXT;
}

function addHexagonsToSet(target) {
    const isIncludeToSet = (target === 'A') ? isIncludeToSetAMode : isIncludeToSetBMode;
    let labelText;
    if (isIncludeToSet) {
        if (target === 'A') {
            isIncludeToSetAMode = false;
        } else {
            isIncludeToSetBMode = false;
        }
        map.getContainer().style.cursor = '';
        labelText = (target === 'A') ? HEXAGONS_INCLUSION_TO_SET_A_FINISHED_STATE_TEXT : HEXAGONS_INCLUSION_TO_SET_B_FINISHED_STATE_TEXT;
    } else {
        isIncludeToSetAMode = (target === 'A');
        isIncludeToSetBMode = (target === 'B');
        clearHexagons();
        clearPoints();
        setsGroup.addTo(map);
        map.getContainer().style.cursor = 'crosshair';
        labelText = (target === 'A') ? HEXAGONS_INCLUSION_TO_SET_A_STARTED_STATE_TEXT : HEXAGONS_INCLUSION_TO_SET_B_STARTED_STATE_TEXT;
    }
    document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = labelText;
}

function swapSets() {
    if (!isIncludeToSetAMode && !isIncludeToSetBMode) {
        [includedToSetACentroids, includedToSetBCentroids] = [includedToSetBCentroids, includedToSetACentroids];
        setsGroup.clearLayers();
        includedToSetACentroids.forEach(item => {
            item.polygon = drawSingleHex(setsGroup, item.h3Index, 'green', 'Included to set A.');
        });
        includedToSetBCentroids.forEach(item => {
            item.polygon = drawSingleHex(setsGroup, item.h3Index, 'blue', 'Included to set B.');
        });
        document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = HEXAGONS_SETS_SWAPPED_STATE_TEXT;
    } else {
        document.getElementById(STATE_LABEL_ELEMENT_ID).innerText = HEXAGONS_SETTING_NOT_FINISHED_ERROR_TEXT;
    }
}

function switchMode(modeId) {
    document.querySelectorAll('.mode-block').forEach(block => {
        block.style.setProperty('display', 'none', 'important');
    });
    const activeBlock = document.getElementById(`block-${modeId}`);
    if (activeBlock) {
        activeBlock.style.removeProperty('display');
    }
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    const clickedBtn = Array.from(document.querySelectorAll('.tab-btn')).find(btn =>
        btn.getAttribute('onclick') && btn.getAttribute('onclick').includes(modeId)
    );
    if (clickedBtn) clickedBtn.classList.add('active');
    clearAll();
    let defaultAction = 'Geography';
    if (modeId === 'macro-view') defaultAction = 'Max';
    if (modeId === 'geo-search') defaultAction = 'Filtering';
    lastAction = defaultAction;
    updateUrlParams(defaultAction);
}

document.addEventListener('DOMContentLoaded', main);