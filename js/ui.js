function getLatLng() {
    let center = map.getCenter();
    document.getElementById(LAT_FORM_ELEMENT_ID).value = center.lat;
    document.getElementById(LNG_FORM_ELEMENT_ID).value = center.lng;
}

function attachDropDownPrompt(dbSnpsList, elementId, isMulti = false) {
    const getLastTerm = (val) => {
        const raw = isMulti ? val.split(',').pop() : val;
        return raw.replace(/\s+/g, '');
    };
    $(function () {
        const $input = $(`#${elementId}`);
        $input.on("keydown", function (event) {
            if (event.keyCode === $.ui.keyCode.TAB && $(this).autocomplete("instance").menu.active) {
                event.preventDefault();
            }
        }).autocomplete({
            source: function (request, response) {
                const term = getLastTerm(request.term).toLowerCase();
                const filteredSnpsList = dbSnpsList.filter(snp =>
                    snp.replace(/\s+/g, '').toLowerCase().startsWith(term)
                );
                response(filteredSnpsList.slice(0, 10));
            },
            search: function () {
                if (getLastTerm(this.value).length <= 2) {
                    return false;
                }
            },
            focus: function () {
                return false;
            },
            select: function (_event, ui) {
                const selected = ui.item.value.replace(/\s+/g, '');
                if (isMulti) {
                    const parts = this.value.split(',');
                    parts.pop();
                    parts.push(selected);
                    this.value = parts.map(p => p.trim()).filter(Boolean).join(', ') + ', ';
                } else {
                    this.value = selected;
                }
                return false;
            }
        });
        $input.on("change blur", function () {
            if (isMulti) {
                this.value = this.value
                    .split(',')
                    .map(p => p.replace(/\s+/g, ''))
                    .filter(Boolean)
                    .join(', ');
            } else {
                this.value = this.value.replace(/\s+/g, '');
            }
        });
    });
}


function updateUncheckedList(i, action) {
    if (document.getElementById(`checkBox${i}`).checked) {
        uncheckedSnpsList = uncheckedSnpsList.filter(item => item !== i);
    } else {
        uncheckedSnpsList.push(i);
    }
    let groupMode = document.getElementById(GLOBAL_GROUP_SELECT_ELEMENT_ID).value;
    let isGrouped = (groupMode === 'grouped');
    if (action === 'Homeland' || action === 'Depth') {
        isGrouped = true;
    } else if (action === 'Geography') {
        isGrouped = false;
    }
    const caption = isGrouped ? 'level' : 'snps';
    drawLayers(dataList, action, caption, isGrouped);
}

function createGradientList(fullPalette, itemsCount = colorBoxesNumber) {
    let gradientList = [];
    let totalItems = itemsCount;
    let paletteSize = fullPalette.length;
    for (let i = 0; i < totalItems; i++) {
        let colorIndex = totalItems > 1 ? Math.floor(i * (paletteSize - 1) / (totalItems - 1)) : 0;
        let targetColor = fullPalette[colorIndex];
        let numberOfItems = 10;
        let rainbow = new Rainbow();
        rainbow.setNumberRange(1, numberOfItems);
        rainbow.setSpectrum("#FFFFFF", targetColor);
        let gradient = [];
        for (let j = 1; j <= numberOfItems; j++) {
            gradient.push("#" + rainbow.colourAt(j));
        }
        gradientList.push(gradient);
    }
    return gradientList;
}

function drawLayers(dataList, action, caption, isGrouped) {
    colorBoxesNumber = dataList.length;
    let colorBoxesInnerHtml = colorBoxesNumber > 0 ? `<span>Hide/show:</span>` : ``;
    for (let i = 0; i < colorBoxesNumber; i++) {
        colorBoxesInnerHtml +=
            `<span class="colorBox tooltip" id="colorBox${i}" data-tooltip="${dataList[i][caption]}">
                <input type="checkbox" class="checkBox" id="checkBox${i}" onclick="updateUncheckedList(${i}, '${action}')"/>
                <label class="checkBoxLabel" id="checkBoxLabel${i}" for="checkBox${i}"></label>
                <span class="tooltiptext">${dataList[i][caption]}</span>
            </span>`;
    }
    document.getElementById(BOXES_ELEMENT_ID).innerHTML = colorBoxesInnerHtml;

    const basePalette = isGrouped ? PALETTE_GROUP : PALETTE_SNPS;
    const validItemsCount = dataList.filter(item => item.level !== 'Insufficient data').length;
    const gradientValues = createGradientList(basePalette, Math.max(1, validItemsCount));

    hexagonsGroup.clearLayers();
    pointsGroup.clearLayers();
    let validColorIdx = 0;
    dataList.forEach((data, i) => {
        const isInsufficient = (data.level === 'Insufficient data');
        const hexColor = isInsufficient ? '#808080' : gradientValues[validColorIdx][9];
        if (!isInsufficient) {
            validColorIdx++;
        }
        if (!uncheckedSnpsList.includes(i)) {
            data['centroids'].forEach(h3Index => {
                let tooltipText = '';
                if (action === 'Homeland') {
                    const levelDisplay = typeof data.level === 'number' ? `${data.level.toFixed(2)}%` : data.level;
                    const factDisplay = Number.isInteger(data.actual_branches) ? data.actual_branches : data.actual_branches.toFixed(1);
                    if (isInsufficient) {
                        const covStr = (data.coverage !== undefined && data.coverage !== null)
                            ? `${data.coverage.toFixed(2)}${data.target_coverage ? ` (< ${data.target_coverage.toFixed(2)})` : ''}`
                            : 'N/A';
                        tooltipText = `
                            <b>Level:</b> ${levelDisplay}<br/>
                            <b>Coverage (Ĉ):</b> ${covStr}<br/>
                            <b>Branches (Fact):</b> ${factDisplay}<br/>
                        `;
                    } else {
                        const vavilovLine = (data.vavilov_score !== undefined && data.vavilov_score !== null)
                            ? `<b>Vavilov Score:</b> ${data.vavilov_score.toFixed(2)}<br/>`
                            : '';
                        const tmrcaLine = (data.tmrca_score !== undefined && data.tmrca_score !== null)
                            ? `<b>TMRCA Score:</b> ${data.tmrca_score.toFixed(2)}<br/>`
                            : '';
                        const coverageLine = (data.coverage !== undefined && data.coverage !== null)
                            ? `<b>Coverage (Ĉ):</b> ${data.coverage.toFixed(2)}<br/>`
                            : '';
                        const rarefactionVal = (data.rarefaction_n !== undefined && data.rarefaction_n !== null)
                            ? (Number.isInteger(data.rarefaction_n) ? data.rarefaction_n : data.rarefaction_n.toFixed(1))
                            : null;
                        const rarefactionLine = rarefactionVal !== null
                            ? `<b>Rarefaction (m):</b> ${rarefactionVal}<br/>`
                            : '';
                        const stdStr = (data.expected_s_std !== undefined && data.expected_s_std !== null)
                            ? ` ± ${data.expected_s_std.toFixed(2)}`
                            : '';
                        const expectedLine = (data.expected_s !== undefined && data.expected_s !== null)
                            ? `<b>Branches (Expected ± SD):</b> ${data.expected_s.toFixed(2)}${stdStr}<br/>`
                            : '';
                        tooltipText = `
                            <b>Level:</b> ${levelDisplay}<br/>
                            ${vavilovLine}
                            ${tmrcaLine}
                            ${coverageLine}
                            ${rarefactionLine}
                            ${expectedLine}
                            <b>Branches (Fact):</b> ${factDisplay}<br/>
                        `;
                    }
                } else {
                    tooltipText = `<b>${caption}:</b> ${data[caption]}`;
                }
                drawSingleHex(hexagonsGroup, h3Index, hexColor, tooltipText);
            });
        }

        const label = document.getElementById(`checkBoxLabel${i}`);
        if (label) {
            if (uncheckedSnpsList.includes(i)) {
                label.style.backgroundColor = '#ccc';
                document.getElementById(`checkBox${i}`).checked = false;
            } else {
                label.style.backgroundColor = hexColor;
                document.getElementById(`checkBox${i}`).checked = true;
            }
        }
    });
    hexagonsGroup.addTo(map);
    map.removeLayer(setsGroup);
}

function drawSingleHex(group, h3Index, hexColor, text) {
    const hexCoords = getHexVertices(h3Index);
    const polygon = L.polygon(hexCoords, {
        color: hexColor,
        weight: 1,
        fillColor: hexColor,
        fillOpacity: 0.6,
        interactive: true
    });
    polygon.bindTooltip(text);
    group.addLayer(polygon);
    return polygon;
}

function getHexVertices(h3Index) {
    return h3.cellToBoundary(h3Index);
}

function toggleUI(forceState) {
    const controls = document.getElementById(CONTROLS_LAYER_ELEMENT_ID);
    const btn = document.getElementById(SCREENSHOT_MODE_BUTTON_ELEMENT_ID);
    const leafletControls = document.querySelectorAll('.leaflet-control');
    const tabsNav = document.querySelector('.tabs-nav');
    const hiddenOpacity = 0.33;
    if (!controls || !btn) return;
    if (typeof forceState === 'boolean') {
        isUiVisible = forceState;
    } else {
        isUiVisible = !isUiVisible;
    }
    const children = controls.children;
    if (isUiVisible) {
        leafletControls.forEach(el => el.style.setProperty('display', 'block', 'important'));
        if (tabsNav) tabsNav.style.removeProperty('display');
        let activeModeId = 'snp-search';
        const activeTabBtn = document.querySelector('.tab-btn.active');
        if (activeTabBtn && activeTabBtn.getAttribute('onclick')) {
            const match = activeTabBtn.getAttribute('onclick').match(/'([^']+)'/);
            if (match) activeModeId = match[1];
        }
        for (let el of children) {
            if (el.classList.contains('mode-block')) {
                if (el.id === `block-${activeModeId}`) {
                    el.style.removeProperty('display');
                } else {
                    el.style.setProperty('display', 'none', 'important');
                }
            } else {
                el.style.removeProperty('display');
            }
        }
        btn.style.opacity = '1';
        btn.style.color = '#000';
    } else {
        leafletControls.forEach(el => el.style.setProperty('display', 'none', 'important'));
        if (tabsNav) tabsNav.style.setProperty('display', 'none', 'important');
        for (let el of children) {
            if (el.id !== SCREENSHOT_MODE_BUTTON_ELEMENT_ID) {
                el.style.setProperty('display', 'none', 'important');
            }
        }
        btn.style.opacity = hiddenOpacity.toString();
        btn.style.color = '#555';
    }
}