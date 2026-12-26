const serviceLabels = {
    homepoint: 'ホームポイント',
    survival_guide: 'サバイバルガイド',
    wanted: 'ウォンテッド',
    waypoint: 'ウェイポイント',
    proto_waypoint: 'プロトウェイポイント'
};
const lang = "jp";

const fromAreaSelect = document.getElementById('from-area');
const toAreaSelect = document.getElementById('to-area');
const areaSearchInput = document.getElementById('area-search');
const fromAreaSearchInput = document.getElementById('from-area-search');
const summaryBox = document.getElementById('summary');
const routeList = document.getElementById('route-list');

let areas = [];
let areasById = new Map();
let areaLabels = new Map();
let locations = [];
let locationsById = new Map();
let routeIndexFrom = new Map();
let routeIndexTo = new Map();

function formatAreaLabel(area) {
    return `${area.name_jp} / ${area.name_en}`;
}

function buildRouteIndex(direction = 'to', waypointEntries = [], protoWaypointEntries = []) {
    const index = new Map();
    const waypointLocationsByArea = new Map();
    const protoWaypointLocationsByArea = new Map();
    const protoDestinationLocationsByArea = new Map();

    const indexLocationsByArea = (locationMap, idPrefix) => {
        locations.forEach((location) => {
            if (!location.id.startsWith(idPrefix)) {
                return;
            }

            if (!locationMap.has(location.area)) {
                locationMap.set(location.area, []);
            }
            locationMap.get(location.area).push(location);
        });
    };

    indexLocationsByArea(waypointLocationsByArea, 'wp_');
    indexLocationsByArea(protoWaypointLocationsByArea, 'proto_waypoint_');
    indexLocationsByArea(protoDestinationLocationsByArea, 'proto_destination_');

    const registerRouteEntry = (service, sourceArea, destinationArea, warp, location) => {
        const key = direction === 'from' ? sourceArea.id : destinationArea.id;
        const areaId = direction === 'from' ? destinationArea.id : sourceArea.id;
        const area = direction === 'from' ? destinationArea : sourceArea;

        if (!index.has(key)) {
            index.set(key, []);
        }

        const routes = index.get(key);
        let existing = routes.find(route =>
            route.areaId === areaId && route.service === service
        );

        if (!existing) {
            existing = {
                areaId,
                area,
                service,
                entries: []
            };
            routes.push(existing);
        }

        existing.entries.push({
            label: location.name_jp,
            description: location.description,
            locationId: location.id,
            pos: location.pos,
            cost: warp.cost,
            time: warp.time,
            conditions: warp.conditions_jp || []
        });
    };

    const register = (service, warpEntries) => {
        warpEntries.forEach((warp) => {
            const location = locationsById.get(warp.to);
            if (!location) {
                return;
            }
            const destinationArea = areasById.get(location.area);
            if (!destinationArea) {
                return;
            }
            const sourceAreas = areas.filter((area) => area.warp_services?.includes(service));

            sourceAreas.forEach((sourceArea) => {
                registerRouteEntry(service, sourceArea, destinationArea, warp, location);
            });
        });
    };

    const registerWanted = (warp) => {
        const sourceLocation = locationsById.get(warp.from);
        const destinationLocation = locationsById.get(warp.to);
        if (!sourceLocation || !destinationLocation) {
            return;
        }

        const sourceArea = areasById.get(sourceLocation.area);
        const destinationArea = areasById.get(destinationLocation.area);
        if (!sourceArea || !destinationArea) {
            return;
        }

        registerRouteEntry('wanted', sourceArea, destinationArea, warp, destinationLocation);
    };

    register('homepoint', window.homepoints || []);
    register('survival_guide', window.survivalGuides || []);
    (window.wantedWarps || []).forEach(registerWanted);
    waypointEntries.forEach((warp) => {
        const sourceAreas = (warp.from?.areas || [])
            .map((areaId) => areasById.get(areaId))
            .filter(Boolean);
        const destinationAreas = (warp.to?.areas || [])
            .map((areaId) => areasById.get(areaId))
            .filter(Boolean);

        sourceAreas.forEach((sourceArea) => {
            destinationAreas.forEach((destinationArea) => {
                const destinationLocations = warp.to?.kind === 'waypoint'
                    ? waypointLocationsByArea.get(destinationArea.id) || []
                    : [];
                const entryLocations = destinationLocations.length > 0
                    ? destinationLocations
                    : [{ name_jp: 'ウェイポイント' }];

                entryLocations.forEach((location) => {
                    registerRouteEntry('waypoint', sourceArea, destinationArea, warp, location);
                });
            });
        });
    });
    protoWaypointEntries.forEach((warp) => {
        if (warp.from?.kind !== 'proto_waypoint') {
            return;
        }

        const sourceAreas = (warp.from.areas || [])
            .map((areaId) => areasById.get(areaId))
            .filter((area) => area && protoWaypointLocationsByArea.has(area.id));
        const destinationAreas = (warp.to?.areas || [])
            .map((areaId) => areasById.get(areaId))
            .filter(Boolean);
        const destinationLocationMap = warp.to?.kind === 'proto_waypoint'
            ? protoWaypointLocationsByArea
            : warp.to?.kind === 'proto_destination'
                ? protoDestinationLocationsByArea
                : null;

        if (!destinationLocationMap) {
            return;
        }

        sourceAreas.forEach((sourceArea) => {
            destinationAreas.forEach((destinationArea) => {
                const destinationLocations = destinationLocationMap.get(destinationArea.id) || [];
                destinationLocations.forEach((location) => {
                    registerRouteEntry('proto_waypoint', sourceArea, destinationArea, warp, location);
                });
            });
        });
    });

    // ソート。なんかしたかったらここでやる。
    // index.forEach((routes) => {
    //     routes.sort((left, right) => left.area.name_jp.localeCompare(right.area.name_jp, 'ja'));
    // });

    return index;
}

function populateAreaSelect(select, selectedValue, query = '') {
    select.innerHTML = '';
    const fragment = document.createDocumentFragment();
    const normalizedQuery = query.trim().toLowerCase();
    const matchedAreas = areas.filter((area) => {
        if (!normalizedQuery) {
            return true;
        }

        const haystack = `${area.name_jp} ${area.name_en}`.toLowerCase();
        return haystack.includes(normalizedQuery);
    });

    if (matchedAreas.length === 0) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = '一致するエリアがありません';
        option.disabled = true;
        fragment.appendChild(option);
        select.appendChild(fragment);
        select.value = '';
        return;
    }

    matchedAreas.forEach((area) => {
        const option = document.createElement('option');
        option.value = area.id;
        option.textContent = `${area.name_jp} (${area.name_en})`;
        fragment.appendChild(option);
    });

    select.appendChild(fragment);
    select.value = matchedAreas.some((area) => area.id === selectedValue)
        ? selectedValue
        : matchedAreas[0]?.id || '';
}

function populateDestinationSelect(sourceAreaId) {
    const routes = routeIndexFrom.get(sourceAreaId) || [];
    const destinationIds = [...new Set(routes.map((route) => route.areaId))];
    const fragment = document.createDocumentFragment();

    destinationIds.forEach((areaId) => {
        const area = areasById.get(areaId);
        if (!area) {
            return;
        }
        const option = document.createElement('option');
        option.value = area.id;
        option.textContent = `${area.name_jp} (${area.name_en})`;
        fragment.appendChild(option);
    });

    toAreaSelect.innerHTML = '';
    toAreaSelect.appendChild(fragment);

    if (!toAreaSelect.value && destinationIds.length > 0) {
        toAreaSelect.value = destinationIds[0];
    }
}
function populateSourceSelect(destinationAreaId, query = '', selectedValue = fromAreaSelect.value) {
    const routes = routeIndexTo.get(destinationAreaId) || [];
    const candidateAreaIds = new Set(routes.map((route) => route.areaId));
    const sourceAreaIds = [...areasById.keys()].filter((areaId) => candidateAreaIds.has(areaId));
    const normalizedQuery = query.trim().toLowerCase();
    const matchedSourceAreaIds = sourceAreaIds.filter((areaId) => {
        const area = areasById.get(areaId);
        return area && `${area.name_jp} ${area.name_en}`.toLowerCase().includes(normalizedQuery);
    });

    fromAreaSelect.innerHTML = '';
    fromAreaSearchInput.disabled = sourceAreaIds.length === 0;

    if (matchedSourceAreaIds.length === 0) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = sourceAreaIds.length === 0
            ? '出発可能なエリアがありません'
            : '一致する出発エリアがありません';
        option.disabled = true;
        fromAreaSelect.appendChild(option);
        fromAreaSelect.value = '';
        return;
    }

    matchedSourceAreaIds.forEach(areaId => {
        const area = areasById.get(areaId);
        if (!area) return;

        const option = document.createElement('option');
        option.value = area.id;
        option.textContent =
            `${area.name_jp} (${area.name_en})`;

        fromAreaSelect.appendChild(option);
    });

    fromAreaSelect.value = matchedSourceAreaIds.includes(selectedValue)
        ? selectedValue
        : matchedSourceAreaIds[0];
}

function getSourceEmptyMessage(destinationAreaId) {
    const hasSourceAreas = (routeIndexTo.get(destinationAreaId) || []).length > 0;
    if (hasSourceAreas && fromAreaSearchInput.value.trim()) {
        return '検索条件に一致する出発エリアがありません。';
    }
    return 'このエリアへ直接移動できるワープはありません。';
}


function renderSummary(fromAreaId, toAreaId) {
    const fromArea = areasById.get(fromAreaId);
    const toArea = areasById.get(toAreaId);

    // if (!fromArea || !toArea) {
    //     summaryBox.innerHTML = '<p>エリア情報を読み込めませんでした。</p>';
    //     return;
    // }
    if (!toArea) {
        summaryBox.innerHTML = '<p>エリア情報を読み込めませんでした。</p>';
        return;
    }

    if (!fromArea) {
        summaryBox.innerHTML = `
            <h2>${toArea.name_jp}</h2>
            <p>${getSourceEmptyMessage(toArea.id)}</p>
        `;
        return;
    }


    // const routes = (routeIndexFrom.get(fromArea.id) || []).filter((route) => route.areaId === toArea.id);
    const routes = (routeIndexTo.get(toArea.id) || []).filter(route => route.areaId === fromArea.id);

    const availableServices = routes.map((route) => serviceLabels[route.service]).join(' / ');

    summaryBox.innerHTML = `
    <h2>${fromArea.name_jp} → ${toArea.name_jp}</h2>
    <p>
      ${availableServices ? `利用可能なワープ: ${availableServices}` : 'この組み合わせには対応するワープがありません。'}
    </p>
  `;
}

function renderRoutes(fromAreaId, toAreaId) {
    const fromArea = areasById.get(fromAreaId);
    const toArea = areasById.get(toAreaId);

    if (!toArea) {
        routeList.innerHTML = '<div class="empty-state">エリア情報を読み込めませんでした。</div>';
        return;
    }
    if (!fromArea) {
        routeList.innerHTML = `<div class="empty-state">${getSourceEmptyMessage(toArea.id)}</div>`;
        return;
    }


    // const routes = (routeIndexFrom.get(fromArea.id) || []).filter((route) => route.areaId === toArea.id);
    const routes = (routeIndexTo.get(toArea.id) || []).filter(route => route.areaId === fromArea.id);


    if (routes.length === 0) {
        routeList.innerHTML = '<div class="empty-state">このエリア間には表示できるワープがありません。</div>';
        return;
    }

    routeList.innerHTML = routes
        .map((route) => {
            const entries = route.entries
                .map((entry) => {
                    const usesCp = route.service === 'waypoint' || route.service === 'proto_waypoint';
                    const costParts = Object.entries(entry.cost || {})
                        // .map(([key, value]) => `${key}: ${value}`) // 行き先によって値段変わる計算までやる意義が薄いから、保留
                        .map(([key, value]) => usesCp ? `${value} ${key.toUpperCase()}` : `${key}`)
                        .join(', ');
                    const locationDetails = [
                        entry.description,
                        entry.pos ? `pos: &lt;${entry.pos}&gt;` : ''
                    ].filter(Boolean).join(' / ');
                    const conditionText = entry.conditions.length > 0 ? entry.conditions.join(', ') : '条件なし';
                    return `
            <li>
              <strong>${entry.label}</strong><br />
                <!-- pos: &lt;${entry.pos}&gt; / コスト: ${costParts || 'なし'} / 条件: ${conditionText} -->
                ${usesCp
                            ? `${locationDetails ? `${locationDetails} / ` : ''}コスト: ${costParts || 'なし'} / 条件: ${conditionText}`
                            : `${entry.description || ''} / pos: &lt;${entry.pos}&gt; / コスト: ${costParts || 'なし'} / 条件: ${conditionText}`}
            </li>
          `;
                })
                .join('');

            return `
        <article class="route-card">
          <h3>${serviceLabels[route.service]}</h3>
          <div class="route-meta">
            <span class="badge">${fromArea.name_jp} → ${toArea.name_jp}</span>
            <span class="badge">${route.entries.length}件</span>
          </div>
          <ul>${entries}</ul>
        </article>
      `;
        })
        .join('');
}

async function loadData() {
    const [areaResponse, locationResponse, homepointResponse, survivalGuideResponse, wantedResponse, waypointResponse, protoWaypointResponse] = await Promise.all([
        fetch('./data/area.json'),
        fetch('./data/locations.json'),
        fetch('./data/warp/homepoints.json'),
        fetch('./data/warp/survival-guides.json'),
        fetch('./data/warp/wanted.json'),
        fetch('./data/warp/waypoints.json'),
        fetch('./data/warp/proto-waypoints.json')
    ]);

    areas = await areaResponse.json();
    locations = await locationResponse.json();
    const homepoints = await homepointResponse.json();
    const survivalGuides = await survivalGuideResponse.json();
    const wantedWarps = await wantedResponse.json();
    const waypoints = await waypointResponse.json();
    const protoWaypoints = await protoWaypointResponse.json();

    areasById = new Map(areas.map((area) => [area.id, area]));
    locationsById = new Map(locations.map((location) => [location.id, location]));
    window.homepoints = homepoints;
    window.survivalGuides = survivalGuides;
    window.wantedWarps = wantedWarps;
    routeIndexFrom = buildRouteIndex('from', waypoints, protoWaypoints);
    routeIndexTo = buildRouteIndex('to', waypoints, protoWaypoints);

    // populateAreaSelect(fromAreaSelect, areas[0]?.id);
    // populateDestinationSelect(fromAreaSelect.value);
    populateAreaSelect(toAreaSelect, areas[0]?.id);
    populateSourceSelect(toAreaSelect.value);
    renderSummary(fromAreaSelect.value, toAreaSelect.value);
    renderRoutes(fromAreaSelect.value, toAreaSelect.value);
}

fromAreaSelect.addEventListener('change', () => {
    // populateDestinationSelect(fromAreaSelect.value);
    renderSummary(fromAreaSelect.value, toAreaSelect.value);
    renderRoutes(fromAreaSelect.value, toAreaSelect.value);
});

toAreaSelect.addEventListener('change', () => {
    fromAreaSearchInput.value = '';
    populateSourceSelect(toAreaSelect.value, '', '');
    renderSummary(fromAreaSelect.value, toAreaSelect.value);
    renderRoutes(fromAreaSelect.value, toAreaSelect.value);
});

const handleAreaSearch = () => {
    const query = areaSearchInput.value;
    const previousDestinationId = toAreaSelect.value;

    populateAreaSelect(toAreaSelect, toAreaSelect.value, query);
    const destinationChanged = toAreaSelect.value !== previousDestinationId;
    if (destinationChanged) {
        fromAreaSearchInput.value = '';
    }
    populateSourceSelect(
        toAreaSelect.value,
        fromAreaSearchInput.value,
        destinationChanged ? '' : fromAreaSelect.value
    );
    renderSummary(fromAreaSelect.value, toAreaSelect.value);
    renderRoutes(fromAreaSelect.value, toAreaSelect.value);
};

areaSearchInput.addEventListener('input', handleAreaSearch);
// Firefox fires the `search` event when the clear (✕) button is used —
// listen for it so clearing the field updates the results there as well.
areaSearchInput.addEventListener('search', handleAreaSearch);

const handleSourceAreaSearch = () => {
    populateSourceSelect(toAreaSelect.value, fromAreaSearchInput.value);
    renderSummary(fromAreaSelect.value, toAreaSelect.value);
    renderRoutes(fromAreaSelect.value, toAreaSelect.value);
};

fromAreaSearchInput.addEventListener('input', handleSourceAreaSearch);
fromAreaSearchInput.addEventListener('search', handleSourceAreaSearch);

loadData().catch((error) => {
    summaryBox.innerHTML = '<p>データの読み込みに失敗しました。</p>';
    routeList.innerHTML = `<div class="empty-state">${error.message}</div>`;
});
