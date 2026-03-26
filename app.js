const STORAGE_KEY = 'busrouteplanner.routes.v7';
const MAPS_PROVIDER_KEY = 'busrouteplanner.mapsProvider';
const DEFAULT_CENTER = [40.4168, -3.7038];

const state = {
  currentRouteId: null,
  routes: loadRoutes(),
  stops: [],
  markers: [],
  routeLayers: [],
  currentStopIndex: 0,
  driverMarker: null,
  routeGeometry: null,
  routeSummary: null,
  deferredPrompt: null,
  lastKnownPosition: null,
  lastImportedSource: null,
  detectedProvider: null,
};

const els = {
  routeName: document.getElementById('routeName'),
  routeDescription: document.getElementById('routeDescription'),
  routingProfile: document.getElementById('routingProfile'),
  travelMode: document.getElementById('travelMode'),
  stopsList: document.getElementById('stopsList'),
  savedRoutes: document.getElementById('savedRoutes'),
  mapTitle: document.getElementById('mapTitle'),
  mapSubtitle: document.getElementById('mapSubtitle'),
  stopCountBadge: document.getElementById('stopCountBadge'),
  routeCountBadge: document.getElementById('routeCountBadge'),
  nextStopName: document.getElementById('nextStopName'),
  nextStopDistance: document.getElementById('nextStopDistance'),
  driverProgress: document.getElementById('driverProgress'),
  driverEta: document.getElementById('driverEta'),
  driverPanel: document.getElementById('driverPanel'),
  driverModeToggle: document.getElementById('driverModeToggle'),
  mapsHelp: document.getElementById('mapsHelp'),
  statusBadge: document.getElementById('statusBadge'),
  installBtn: document.getElementById('installBtn'),
  stopTemplate: document.getElementById('stopItemTemplate'),
  mapsProvider: document.getElementById('mapsProvider'),
  detectedMapsProvider: document.getElementById('detectedMapsProvider')
};

const map = L.map('map', { zoomControl: true }).setView(DEFAULT_CENTER, 12);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);
map.on('click', (e) => addStop(e.latlng.lat, e.latlng.lng));

bindEvents();
registerPWA();
bootstrapFromUrl();
renderSavedRoutes();
renderStops();
updateDriverPanel();
initializeMapsProvider();
updateMapsHelp();

function bindEvents() {
  document.getElementById('newRouteBtn').addEventListener('click', resetEditor);
  document.getElementById('saveRouteBtn').addEventListener('click', saveCurrentRoute);
  document.getElementById('clearStopsBtn').addEventListener('click', clearStops);
  document.getElementById('fitRouteBtn').addEventListener('click', fitRoute);
  document.getElementById('recalculateBtn').addEventListener('click', () => drawRoute(true));
  document.getElementById('driverModeToggle').addEventListener('change', toggleDriverMode);
  document.getElementById('advanceStopBtn').addEventListener('click', advanceToNextStop);
  document.getElementById('centerDriverBtn').addEventListener('click', centerDriverMarker);
  document.getElementById('locateBtn').addEventListener('click', locateUser);
  document.getElementById('exportBtn').addEventListener('click', exportRoutes);
  document.getElementById('importInput').addEventListener('change', importRoutes);
  document.getElementById('importGpxInput').addEventListener('change', importGpx);
  document.getElementById('openMapsBtn').addEventListener('click', openFullRouteInMaps);
  document.getElementById('copyMapsLinkBtn').addEventListener('click', copyMapsLink);
  document.getElementById('openGoogleMapsBtn').addEventListener('click', openFullRouteInGoogleMaps);
  document.getElementById('copyGoogleMapsBtn').addEventListener('click', copyGoogleMapsLink);
  document.getElementById('copyShareLinkBtn').addEventListener('click', copyShareableLink);
  document.getElementById('shareBtn').addEventListener('click', shareRoute);
  document.getElementById('navNextDefaultBtn').addEventListener('click', openNextStopInDefaultMaps);
  document.getElementById('navNextGoogleBtn').addEventListener('click', openNextStopInGoogleMaps);
  document.getElementById('navNextAppleBtn').addEventListener('click', openNextStopInAppleMaps);
  els.mapsProvider.addEventListener('change', onMapsProviderChange);
  els.routingProfile.addEventListener('change', () => drawRoute(true));
  els.routeName.addEventListener('input', updateTitles);
  els.routeDescription.addEventListener('input', updateTitles);
  els.installBtn.addEventListener('click', installApp);
}

function registerPWA() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    state.deferredPrompt = event;
    els.installBtn.classList.remove('hidden');
  });
}

async function installApp() {
  if (!state.deferredPrompt) return;
  state.deferredPrompt.prompt();
  await state.deferredPrompt.userChoice.catch(() => null);
  state.deferredPrompt = null;
  els.installBtn.classList.add('hidden');
}

function bootstrapFromUrl() {
  const payload = readRouteFromHash();
  if (!payload) return;
  hydrateRoute(payload, { saveAsCurrent: false });
  setStatus('Ruta cargada desde enlace');
}

function addStop(lat, lng, name = '') {
  const stopNumber = state.stops.length + 1;
  state.stops.push({
    id: crypto.randomUUID(),
    name: name || `Parada ${stopNumber}`,
    lat,
    lng
  });
  renderStops();
  drawRoute(true);
}

function renderStops() {
  els.stopsList.innerHTML = '';
  els.stopCountBadge.textContent = String(state.stops.length);

  if (!state.stops.length) {
    els.stopsList.innerHTML = '<div class="empty-state">Todavía no hay paradas. Haz clic en el mapa para crear la primera.</div>';
    drawRoute(false);
    updateDriverPanel();
    updateMapsHelp();
    return;
  }

  state.stops.forEach((stop, index) => {
    const fragment = els.stopTemplate.content.cloneNode(true);
    const item = fragment.querySelector('.stop-item');
    const indexEl = fragment.querySelector('.stop-index');
    const inputEl = fragment.querySelector('.stop-name-input');
    const coordsEl = fragment.querySelector('.stop-coords');
    const removeBtn = fragment.querySelector('.remove-btn');
    const focusBtn = fragment.querySelector('.focus-btn');
    const openStopGoogleBtn = fragment.querySelector('.open-stop-google-btn');
    const handle = fragment.querySelector('.drag-handle');

    item.dataset.id = stop.id;
    item.draggable = true;
    indexEl.textContent = index + 1;
    inputEl.value = stop.name;
    coordsEl.textContent = `${stop.lat.toFixed(5)}, ${stop.lng.toFixed(5)}`;

    inputEl.addEventListener('input', (e) => {
      stop.name = e.target.value || `Parada ${index + 1}`;
      updateDriverPanel(state.lastKnownPosition);
      redrawPopups();
    });

    removeBtn.addEventListener('click', () => {
      state.stops = state.stops.filter(s => s.id !== stop.id);
      if (state.currentStopIndex >= state.stops.length) {
        state.currentStopIndex = Math.max(0, state.stops.length - 1);
      }
      renderStops();
      drawRoute(true);
    });

    focusBtn.addEventListener('click', () => map.setView([stop.lat, stop.lng], 16));
    openStopGoogleBtn.addEventListener('click', () => window.open(buildGoogleMapsSearchUrl(stop), '_blank', 'noopener,noreferrer'));

    handle.addEventListener('mousedown', () => { handle.style.cursor = 'grabbing'; });
    handle.addEventListener('mouseup', () => { handle.style.cursor = 'grab'; });

    item.addEventListener('dragstart', () => item.classList.add('dragging'));
    item.addEventListener('dragend', () => {
      item.classList.remove('dragging');
      handle.style.cursor = 'grab';
    });

    els.stopsList.appendChild(fragment);
  });

  setupDragAndDrop();
  updateDriverPanel(state.lastKnownPosition);
  updateMapsHelp();
}

function setupDragAndDrop() {
  els.stopsList.ondragover = (e) => {
    e.preventDefault();
    const dragging = els.stopsList.querySelector('.dragging');
    if (!dragging) return;
    const siblings = [...els.stopsList.querySelectorAll('.stop-item:not(.dragging)')];
    const nextSibling = siblings.find((sibling) => {
      const box = sibling.getBoundingClientRect();
      return e.clientY <= box.top + box.height / 2;
    });
    els.stopsList.insertBefore(dragging, nextSibling || null);
  };

  els.stopsList.ondrop = () => {
    const orderedIds = [...els.stopsList.querySelectorAll('.stop-item')].map(item => item.dataset.id);
    state.stops = orderedIds.map(id => state.stops.find(stop => stop.id === id)).filter(Boolean);
    renderStops();
    drawRoute(true);
  };
}

async function drawRoute(fetchRoadRoute = true) {
  clearRouteLayers();
  state.routeGeometry = null;
  state.routeSummary = null;

  if (!state.stops.length) {
    clearMarkers();
    updateTitles();
    return;
  }

  if (fetchRoadRoute && state.stops.length > 1) {
    setStatus('Calculando por carretera...');
    try {
      const routeData = await getRoadRoute(state.stops, els.routingProfile.value);
      state.routeGeometry = routeData.geometry;
      state.routeSummary = {
        distanceKm: routeData.distance / 1000,
        durationMin: routeData.duration / 60
      };
      const roadLine = L.polyline(routeData.geometry, {
        weight: 6,
        opacity: 0.95,
        color: '#3b82f6'
      }).addTo(map);
      state.routeLayers.push(roadLine);
      setStatus('Trazado actualizado');
    } catch {
      drawFallbackPolyline();
      setStatus('Sin trazado por carretera. Mostrando línea directa');
    }
  } else {
    drawFallbackPolyline();
  }

  drawMarkers();
  if (els.driverModeToggle.checked && state.stops[state.currentStopIndex]) highlightCurrentTarget();
  updateTitles();
  updateDriverPanel(state.lastKnownPosition);
  updateMapsHelp();
}

async function getRoadRoute(stops, profile) {
  const profileMap = { driving: 'driving', walking: 'foot', cycling: 'bike' };
  const coords = stops.map(stop => `${stop.lng},${stop.lat}`).join(';');
  const serviceProfile = profileMap[profile] || 'driving';
  const url = `https://router.project-osrm.org/route/v1/${serviceProfile}/${coords}?overview=full&geometries=geojson`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('No route');
  const data = await response.json();
  const route = data.routes?.[0];
  if (!route?.geometry?.coordinates?.length) throw new Error('No geometry');
  return {
    geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distance: route.distance,
    duration: route.duration
  };
}

function drawFallbackPolyline() {
  if (state.stops.length < 2) return;
  const latLngs = state.stops.map(stop => [stop.lat, stop.lng]);
  const fallbackLine = L.polyline(latLngs, {
    weight: 5,
    opacity: 0.9,
    color: '#34d399',
    dashArray: '10 8'
  }).addTo(map);
  state.routeLayers.push(fallbackLine);
  state.routeSummary = {
    distanceKm: estimateStopsDistance(state.stops),
    durationMin: null
  };
}

function drawMarkers() {
  clearMarkers();
  state.stops.forEach((stop, index) => {
    const icon = L.divIcon({
      className: 'custom-div-icon',
      html: `<div class="marker-pin ${index === 0 ? 'marker-start' : 'marker-stop'}"><span>${index + 1}</span></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 24]
    });

    const marker = L.marker([stop.lat, stop.lng], { icon }).addTo(map);
    marker.bindPopup(buildStopPopup(stop));
    state.markers.push(marker);
  });
}

function redrawPopups() {
  state.markers.forEach((marker, index) => {
    const stop = state.stops[index];
    if (stop) marker.bindPopup(buildStopPopup(stop));
  });
}

function buildStopPopup(stop) {
  return `<strong>${escapeHtml(stop.name)}</strong><br>${stop.lat.toFixed(5)}, ${stop.lng.toFixed(5)}<br><br><a class="route-popup-link" href="${buildGoogleMapsSearchUrl(stop)}" target="_blank" rel="noopener noreferrer">Abrir en Google Maps</a>`;
}

function highlightCurrentTarget() {
  const stop = state.stops[state.currentStopIndex];
  if (!stop) return;
  const halo = L.circleMarker([stop.lat, stop.lng], {
    radius: 18,
    color: '#ef4444',
    weight: 3,
    fillOpacity: 0.15
  }).addTo(map);
  state.routeLayers.push(halo);
}

function saveCurrentRoute() {
  const name = els.routeName.value.trim() || 'Ruta sin nombre';
  const description = els.routeDescription.value.trim();

  if (!state.stops.length) {
    alert('Añade al menos una parada antes de guardar la ruta.');
    return;
  }

  const route = {
    id: state.currentRouteId || crypto.randomUUID(),
    name,
    description,
    travelMode: els.travelMode.value,
    routingProfile: els.routingProfile.value,
    stops: structuredClone(state.stops),
    updatedAt: new Date().toISOString()
  };

  const existingIndex = state.routes.findIndex(r => r.id === route.id);
  if (existingIndex >= 0) state.routes[existingIndex] = route;
  else state.routes.unshift(route);

  state.currentRouteId = route.id;
  persistRoutes();
  renderSavedRoutes();
  syncHashWithCurrentRoute();
  setStatus('Ruta guardada');
}

function renderSavedRoutes() {
  els.savedRoutes.innerHTML = '';
  els.routeCountBadge.textContent = String(state.routes.length);

  if (!state.routes.length) {
    els.savedRoutes.innerHTML = '<div class="empty-state">No hay rutas guardadas todavía.</div>';
    return;
  }

  state.routes.forEach(route => {
    const card = document.createElement('div');
    card.className = 'route-card';
    card.innerHTML = `
      <div class="route-card-main">
        <h3>${escapeHtml(route.name)}</h3>
        <p>${route.stops.length} paradas · ${route.description ? escapeHtml(route.description) : 'Sin descripción'}</p>
      </div>
      <div class="route-card-actions">
        <button class="icon-btn load-btn" title="Cargar">↗</button>
        <button class="icon-btn route-google-btn" title="Abrir en Google Maps">🗺️</button>
        <button class="icon-btn route-share-btn" title="Copiar enlace">🔗</button>
        <button class="icon-btn delete-btn" title="Eliminar">🗑</button>
      </div>
    `;

    card.querySelector('.load-btn').addEventListener('click', () => loadRoute(route.id));
    card.querySelector('.route-google-btn').addEventListener('click', () => {
      const url = buildGoogleMapsDirectionsUrl(route.stops, route.travelMode || els.travelMode.value);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    });
    card.querySelector('.route-share-btn').addEventListener('click', async () => {
      await writeToClipboard(buildShareUrl(route));
      setStatus('Enlace compartible copiado');
    });
    card.querySelector('.delete-btn').addEventListener('click', () => deleteRoute(route.id));
    els.savedRoutes.appendChild(card);
  });
}

function loadRoute(id) {
  const route = state.routes.find(r => r.id === id);
  if (!route) return;
  hydrateRoute(route, { saveAsCurrent: true });
  setStatus('Ruta cargada');
}

function hydrateRoute(route, { saveAsCurrent } = { saveAsCurrent: true }) {
  state.currentRouteId = saveAsCurrent ? route.id : null;
  state.stops = structuredClone(route.stops || []);
  state.lastImportedSource = route.source || null;
  state.currentStopIndex = 0;
  els.routeName.value = route.name || '';
  els.routeDescription.value = route.description || '';
  els.travelMode.value = route.travelMode || 'driving';
  els.routingProfile.value = route.routingProfile || 'driving';
  renderStops();
  drawRoute(true);
  fitRoute();
  syncHashWithCurrentRoute();
}

function deleteRoute(id) {
  state.routes = state.routes.filter(r => r.id !== id);
  if (state.currentRouteId === id) resetEditor();
  persistRoutes();
  renderSavedRoutes();
}

function resetEditor() {
  state.currentRouteId = null;
  state.stops = [];
  state.lastImportedSource = null;
  state.currentStopIndex = 0;
  state.routeGeometry = null;
  state.routeSummary = null;
  els.routeName.value = '';
  els.routeDescription.value = '';
  els.travelMode.value = 'driving';
  els.routingProfile.value = 'driving';
  location.hash = '';
  renderStops();
  drawRoute(false);
  setStatus('Editor limpio');
}

function clearStops() {
  state.stops = [];
  state.currentStopIndex = 0;
  renderStops();
  drawRoute(false);
}

function fitRoute() {
  const boundsPoints = state.routeGeometry?.length ? state.routeGeometry : state.stops.map(stop => [stop.lat, stop.lng]);
  if (!boundsPoints.length) return;
  map.fitBounds(L.latLngBounds(boundsPoints).pad(0.15));
}

function toggleDriverMode(e) {
  const enabled = e.target.checked;
  els.driverPanel.classList.toggle('hidden', !enabled);
  state.currentStopIndex = 0;
  drawRoute(false);
  updateDriverPanel(state.lastKnownPosition);
}

function updateDriverPanel(userLatLng = null) {
  if (!els.driverModeToggle.checked) return;
  const stop = state.stops[state.currentStopIndex];
  if (!stop) {
    els.nextStopName.textContent = '—';
    els.nextStopDistance.textContent = 'Añade una ruta para empezar';
    els.driverProgress.textContent = '0/0';
    els.driverEta.textContent = 'Sin ruta activa';
    return;
  }

  els.nextStopName.textContent = `${state.currentStopIndex + 1}. ${stop.name}`;
  els.nextStopDistance.textContent = userLatLng
    ? `${distanceInKm(userLatLng.lat, userLatLng.lng, stop.lat, stop.lng).toFixed(2)} km aprox.`
    : 'Usa “Mi ubicación” para calcular distancia';

  els.driverProgress.textContent = `${Math.min(state.currentStopIndex + 1, state.stops.length)}/${state.stops.length}`;
  if (state.routeSummary?.durationMin) {
    const remainingRatio = (state.stops.length - 1 - state.currentStopIndex) / Math.max(1, state.stops.length - 1);
    const remainingMinutes = Math.max(1, Math.round(state.routeSummary.durationMin * Math.max(0, remainingRatio)));
    els.driverEta.textContent = `Aprox. ${remainingMinutes} min restantes`;
  } else {
    els.driverEta.textContent = 'Tiempo estimado no disponible';
  }
}

function advanceToNextStop() {
  if (!state.stops.length) return;
  state.currentStopIndex = Math.min(state.currentStopIndex + 1, state.stops.length - 1);
  drawRoute(false);
  updateDriverPanel(state.lastKnownPosition);
}

function centerDriverMarker() {
  if (!state.driverMarker) return;
  map.setView(state.driverMarker.getLatLng(), 16);
}

function locateUser() {
  if (!navigator.geolocation) {
    alert('Tu navegador no soporta geolocalización.');
    return;
  }

  navigator.geolocation.getCurrentPosition((pos) => {
    const { latitude, longitude } = pos.coords;
    const latlng = { lat: latitude, lng: longitude };
    state.lastKnownPosition = latlng;

    if (state.driverMarker) state.driverMarker.remove();
    const icon = L.divIcon({
      className: 'custom-div-icon',
      html: '<div class="marker-pin marker-bus"><span>🚌</span></div>',
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });
    state.driverMarker = L.marker([latitude, longitude], { icon }).addTo(map);
    map.setView([latitude, longitude], 15);
    updateDriverPanel(latlng);
    setStatus('Ubicación actualizada');
  }, () => {
    alert('No se pudo obtener tu ubicación.');
  }, { enableHighAccuracy: true, timeout: 8000 });
}

function openFullRouteInMaps() {
  const provider = getSelectedMapsProvider();
  const urls = buildProviderRouteUrls(provider, state.stops, els.travelMode.value);
  if (!urls.length) return;
  openUrlsInSequence(urls);
  setStatus(`Ruta abierta en ${providerDisplayName(provider)}${urls.length > 1 ? ` por tramos (${urls.length})` : ''}`);
}

async function copyMapsLink() {
  const provider = getSelectedMapsProvider();
  const urls = buildProviderRouteUrls(provider, state.stops, els.travelMode.value);
  if (!urls.length) return;
  if (urls.length > 1) {
    alert(`Esta ruta necesita varios tramos en ${providerDisplayName(provider)}. Se copiará el primer tramo. Para abrirla completa, usa “Abrir ruta en app de mapas”.`);
  }
  const ok = await writeToClipboard(urls[0]);
  setStatus(ok ? `Enlace de ${providerDisplayName(provider)} copiado` : 'No se pudo copiar automáticamente');
}

function openFullRouteInGoogleMaps() {
  if (state.stops.length > 10) {
    openRouteInGoogleMapsSegments(state.stops, els.travelMode.value);
    return;
  }
  const url = buildGoogleMapsDirectionsUrl(state.stops, els.travelMode.value);
  if (url) window.open(url, '_blank', 'noopener,noreferrer');
}

async function copyGoogleMapsLink() {
  if (state.stops.length > 10) {
    alert('La ruta tiene demasiadas paradas para un único enlace de Google Maps. Usa “Abrir ruta en Google Maps” y la app abrirá la ruta por tramos.');
    return;
  }
  const url = buildGoogleMapsDirectionsUrl(state.stops, els.travelMode.value);
  if (!url) return;
  const ok = await writeToClipboard(url);
  setStatus(ok ? 'Enlace de Google Maps copiado' : 'No se pudo copiar automáticamente');
}

async function copyShareableLink() {
  const route = makeCurrentRouteSnapshot();
  if (!route.stops.length) {
    alert('Primero crea una ruta con al menos una parada.');
    return;
  }
  const ok = await writeToClipboard(buildShareUrl(route));
  setStatus(ok ? 'Enlace compartible copiado' : 'No se pudo copiar automáticamente');
}

async function shareRoute() {
  const route = makeCurrentRouteSnapshot();
  if (!route.stops.length) {
    alert('Primero crea una ruta con al menos una parada.');
    return;
  }
  const url = buildShareUrl(route);
  if (navigator.share) {
    try {
      await navigator.share({ title: route.name || 'Ruta de bus', text: route.description || 'Ruta compartida', url });
      setStatus('Ruta compartida');
      return;
    } catch {}
  }
  const ok = await writeToClipboard(url);
  setStatus(ok ? 'Enlace compartible copiado' : 'No se pudo compartir');
}

function openNextStopInGoogleMaps() {
  const stop = state.stops[state.currentStopIndex];
  if (!stop) {
    alert('No hay siguiente parada.');
    return;
  }
  window.open(buildGoogleMapsDirectionsToStop(stop), '_blank', 'noopener,noreferrer');
}

function openNextStopInDefaultMaps() {
  const stop = state.stops[state.currentStopIndex];
  if (!stop) {
    alert('No hay siguiente parada.');
    return;
  }
  const provider = getSelectedMapsProvider();
  const url = buildProviderNextStopUrl(provider, stop);
  if (!url) return;
  window.open(url, '_blank', 'noopener,noreferrer');
  setStatus(`Siguiente parada abierta en ${providerDisplayName(provider)}`);
}

function openNextStopInAppleMaps() {
  const stop = state.stops[state.currentStopIndex];
  if (!stop) {
    alert('No hay siguiente parada.');
    return;
  }
  window.open(buildAppleMapsDirectionsUrl(stop), '_blank', 'noopener,noreferrer');
}

function exportRoutes() {
  const blob = new Blob([JSON.stringify(state.routes, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'rutas-bus-v4.json';
  a.click();
  URL.revokeObjectURL(url);
}


function importGpx(e) {
  const file = e.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const route = parseGpxToRoute(String(reader.result || ''), file.name);
      if (!route.stops.length) throw new Error('El GPX no contiene puntos utilizables');

      state.currentRouteId = null;
      state.stops = route.stops;
      state.currentStopIndex = 0;
      state.lastImportedSource = 'gpx';
      els.routeName.value = route.name;
      els.routeDescription.value = route.description;
      renderStops();
      await drawRoute(true);
      fitRoute();
      setStatus(`GPX importado: ${route.stops.length} paradas`);
    } catch (error) {
      console.error(error);
      alert('No se pudo importar el GPX. Revisa que tenga waypoints, ruta o track válidos.');
    } finally {
      e.target.value = '';
    }
  };
  reader.readAsText(file);
}

function parseGpxToRoute(xmlText, fileName = 'ruta.gpx') {
  const parser = new DOMParser();
  const xml = parser.parseFromString(xmlText, 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('XML inválido');

  const routeName = readFirstText(xml, ['metadata > name', 'trk > name', 'rte > name']) || fileName.replace(/\.gpx$/i, '');
  const routeDescription = readFirstText(xml, ['metadata > desc', 'trk > desc', 'rte > desc']) || 'Importada desde GPX';

  let points = extractNamedPoints(xml, 'wpt');
  if (!points.length) points = extractNamedPoints(xml, 'rte > rtept');
  if (!points.length) points = extractTrackStops(xml);

  const deduped = dedupeSequentialPoints(points).map((point, index) => ({
    id: crypto.randomUUID(),
    lat: point.lat,
    lng: point.lng,
    name: point.name || `Parada ${index + 1}`
  }));

  return {
    name: routeName || 'Ruta importada GPX',
    description: routeDescription,
    source: 'gpx',
    stops: deduped
  };
}

function extractNamedPoints(xml, selector) {
  return [...xml.querySelectorAll(selector)].map((node, index) => ({
    lat: Number(node.getAttribute('lat')),
    lng: Number(node.getAttribute('lon')),
    name: readNodeText(node, 'name') || readNodeText(node, 'desc') || `Parada ${index + 1}`
  })).filter(isValidPoint);
}

function extractTrackStops(xml) {
  const trackPoints = [...xml.querySelectorAll('trkseg > trkpt')].map((node, index) => ({
    lat: Number(node.getAttribute('lat')),
    lng: Number(node.getAttribute('lon')),
    name: readNodeText(node, 'name') || ''
  })).filter(isValidPoint);

  if (!trackPoints.length) return [];
  if (trackPoints.length <= 25) return trackPoints.map((point, index) => ({ ...point, name: point.name || `Parada ${index + 1}` }));

  const targetStops = Math.min(25, Math.max(8, Math.ceil(trackPoints.length / 20)));
  const sampled = [];
  for (let i = 0; i < targetStops; i++) {
    const pointIndex = Math.round((i * (trackPoints.length - 1)) / Math.max(1, targetStops - 1));
    const point = trackPoints[pointIndex];
    sampled.push({ ...point, name: point.name || `Parada ${i + 1}` });
  }
  return sampled;
}

function dedupeSequentialPoints(points) {
  return points.filter((point, index) => {
    if (!isValidPoint(point)) return false;
    const previous = points[index - 1];
    return !previous || Math.abs(previous.lat - point.lat) > 0.00001 || Math.abs(previous.lng - point.lng) > 0.00001;
  });
}

function isValidPoint(point) {
  return Number.isFinite(point?.lat) && Number.isFinite(point?.lng);
}

function readNodeText(node, selector) {
  return node.querySelector(selector)?.textContent?.trim() || '';
}

function readFirstText(xml, selectors) {
  for (const selector of selectors) {
    const value = xml.querySelector(selector)?.textContent?.trim();
    if (value) return value;
  }
  return '';
}

function importRoutes(e) {
  const file = e.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(reader.result);
      if (!Array.isArray(imported)) throw new Error('Formato inválido');
      state.routes = imported;
      persistRoutes();
      renderSavedRoutes();
      setStatus('Rutas importadas');
    } catch {
      alert('No se pudo importar el archivo JSON.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

function updateTitles() {
  const name = els.routeName.value.trim() || 'Ruta en edición';
  els.mapTitle.textContent = name;

  const summaryParts = [];
  if (state.stops.length) summaryParts.push(`${state.stops.length} paradas`);
  if (state.routeSummary?.distanceKm) summaryParts.push(`${state.routeSummary.distanceKm.toFixed(1)} km`);
  if (state.routeSummary?.durationMin) summaryParts.push(`${Math.round(state.routeSummary.durationMin)} min`);

  els.mapSubtitle.textContent = summaryParts.length
    ? `${summaryParts.join(' · ')} · Compartible e instalable como app`
    : 'Diseña rutas visuales, compártelas y úsalas como app instalada.';
}

function updateMapsHelp() {
  const provider = getSelectedMapsProvider();
  if (state.stops.length < 2) {
    els.mapsHelp.textContent = `La app ha detectado ${providerDisplayName(state.detectedProvider || detectAvailableMapsProvider())}. Puedes dejar el modo Auto o elegir Maps, Google Maps o Waze como predeterminada. Con 2 o más paradas podrás abrir la ruta completa.`;
    return;
  }

  const waypointCount = Math.max(0, state.stops.length - 2);
  const urls = buildProviderRouteUrls(provider, state.stops, els.travelMode.value);
  const parts = [];
  parts.push(`App predeterminada: ${providerDisplayName(provider)}.`);

  if (provider === 'apple') {
    parts.push(state.stops.length === 2
      ? 'Maps abrirá esta ruta completa directamente.'
      : `Maps abrirá esta ruta por tramos entre paradas consecutivas (${Math.max(1, urls.length)} tramos).`);
  } else if (provider === 'google') {
    parts.push(waypointCount <= 9
      ? `Google Maps admite esta ruta completa con ${waypointCount} paradas intermedias.`
      : `Google Maps la dividirá automáticamente en ${Math.max(1, urls.length)} tramos.`);
  } else if (provider === 'waze') {
    parts.push(`Waze abrirá la ruta por tramos hacia cada parada (${Math.max(1, urls.length)} tramos).`);
  }

  if (state.routeSummary?.distanceKm) parts.push(`Distancia estimada: ${state.routeSummary.distanceKm.toFixed(1)} km.`);
  if (state.routeSummary?.durationMin) parts.push(`Tiempo estimado: ${Math.round(state.routeSummary.durationMin)} min.`);
  parts.push('El enlace compartible conserva todas las paradas dentro de la propia app.');
  els.mapsHelp.textContent = parts.join(' ');
}


function setStatus(text) {
  els.statusBadge.textContent = text;
}


function openRouteInGoogleMapsSegments(stops, travelMode = 'driving') {
  const chunks = buildGoogleMapsSegments(stops, travelMode);
  if (!chunks.length) return;

  openUrlsInSequence(chunks);

  const sourceLabel = state.lastImportedSource === 'gpx' ? 'GPX' : 'ruta';
  setStatus(`${sourceLabel} abierto en Google Maps por tramos (${chunks.length})`);
}



function initializeMapsProvider() {
  state.detectedProvider = detectAvailableMapsProvider();
  const saved = localStorage.getItem(MAPS_PROVIDER_KEY) || 'auto';
  els.mapsProvider.value = ['auto', 'apple', 'google', 'waze'].includes(saved) ? saved : 'auto';
  updateDetectedProviderUi();
}

function onMapsProviderChange() {
  localStorage.setItem(MAPS_PROVIDER_KEY, els.mapsProvider.value);
  updateDetectedProviderUi();
  updateMapsHelp();
  setStatus(`App de mapas predeterminada: ${providerDisplayName(getSelectedMapsProvider())}`);
}

function updateDetectedProviderUi() {
  const detected = state.detectedProvider || detectAvailableMapsProvider();
  els.detectedMapsProvider.textContent = `${providerDisplayName(detected)}${els.mapsProvider.value === 'auto' ? ' · usando Auto' : ''}`;
}

function detectAvailableMapsProvider() {
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(platform) && 'ontouchend' in document)) return 'apple';
  if (/Android/i.test(ua)) {
    if (/Waze/i.test(ua)) return 'waze';
    return 'google';
  }
  if (/Mac/i.test(platform)) return 'apple';
  return 'google';
}

function getSelectedMapsProvider() {
  const selected = els.mapsProvider?.value || 'auto';
  return selected === 'auto' ? (state.detectedProvider || detectAvailableMapsProvider()) : selected;
}

function providerDisplayName(provider) {
  switch (provider) {
    case 'apple': return 'Maps';
    case 'waze': return 'Waze';
    default: return 'Google Maps';
  }
}

function buildProviderRouteUrls(provider, stops, travelMode = 'driving') {
  switch (provider) {
    case 'apple': return buildAppleMapsRouteUrls(stops, travelMode);
    case 'waze': return buildWazeRouteUrls(stops);
    default: return buildGoogleMapsSegments(stops, travelMode);
  }
}

function buildProviderNextStopUrl(provider, stop) {
  switch (provider) {
    case 'apple': return buildAppleMapsDirectionsUrl(stop);
    case 'waze': return buildWazeNavigateUrl(stop);
    default: return buildGoogleMapsDirectionsToStop(stop);
  }
}

function openUrlsInSequence(urls) {
  urls.forEach((url, index) => {
    setTimeout(() => window.open(url, '_blank', 'noopener,noreferrer'), index * 350);
  });
}

function buildAppleMapsRouteUrls(stops, travelMode = 'driving') {
  if (!stops.length) {
    alert('Primero crea o importa una ruta con al menos una parada.');
    return [];
  }
  if (stops.length === 1) return [buildAppleMapsSearchUrl(stops[0])];
  if (stops.length === 2) return [buildAppleMapsDirectionsBetweenStops(stops[0], stops[1], travelMode)];

  const urls = [];
  for (let i = 1; i < stops.length; i++) {
    urls.push(buildAppleMapsDirectionsBetweenStops(stops[i - 1], stops[i], travelMode));
  }
  return urls;
}

function buildAppleMapsSearchUrl(stop) {
  const params = new URLSearchParams({ q: toLatLngString(stop), ll: toLatLngString(stop) });
  return `https://maps.apple.com/?${params.toString()}`;
}

function buildAppleMapsDirectionsBetweenStops(origin, destination, travelMode = 'driving') {
  const params = new URLSearchParams({
    saddr: toLatLngString(origin),
    daddr: toLatLngString(destination),
    dirflg: mapAppleDirectionFlag(travelMode)
  });
  return `https://maps.apple.com/?${params.toString()}`;
}

function buildGoogleMapsSegments(stops, travelMode = 'driving') {
  if (!stops.length) {
    alert('Primero crea o importa una ruta con al menos una parada.');
    return [];
  }
  if (stops.length === 1) return [buildGoogleMapsSearchUrl(stops[0])];

  const segments = [];
  const maxStopsPerSegment = 11;
  let startIndex = 0;

  while (startIndex < stops.length - 1) {
    const segmentStops = stops.slice(startIndex, Math.min(stops.length, startIndex + maxStopsPerSegment));
    const url = buildGoogleMapsDirectionsUrl(segmentStops, travelMode);
    if (url) segments.push(url);

    if (startIndex + maxStopsPerSegment >= stops.length) break;
    startIndex += maxStopsPerSegment - 1;
  }

  return segments;
}

function buildWazeRouteUrls(stops) {
  if (!stops.length) {
    alert('Primero crea o importa una ruta con al menos una parada.');
    return [];
  }
  return stops.map(stop => buildWazeNavigateUrl(stop));
}

function buildWazeNavigateUrl(stop) {
  const params = new URLSearchParams({
    ll: toLatLngString(stop),
    navigate: 'yes'
  });
  return `https://www.waze.com/ul?${params.toString()}`;
}

function buildGoogleMapsDirectionsUrl(stops, travelMode = 'driving') {
  if (!stops.length) {
    alert('Primero crea una ruta con al menos una parada.');
    return '';
  }
  if (stops.length === 1) return buildGoogleMapsSearchUrl(stops[0]);

  const origin = stops[0];
  const destination = stops[stops.length - 1];
  const intermediateStops = stops.slice(1, -1).slice(0, 9);
  const params = new URLSearchParams({
    api: '1',
    origin: toLatLngString(origin),
    destination: toLatLngString(destination),
    travelmode: normalizeTravelMode(travelMode)
  });
  if (intermediateStops.length) params.set('waypoints', intermediateStops.map(toLatLngString).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function buildGoogleMapsSearchUrl(stop) {
  const params = new URLSearchParams({ api: '1', query: toLatLngString(stop) });
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

function buildGoogleMapsDirectionsToStop(stop) {
  const params = new URLSearchParams({
    api: '1',
    destination: toLatLngString(stop),
    travelmode: normalizeTravelMode(els.travelMode.value),
    dir_action: 'navigate'
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function buildAppleMapsDirectionsUrl(stop) {
  const params = new URLSearchParams({ daddr: toLatLngString(stop), dirflg: mapAppleDirectionFlag(els.travelMode.value) });
  return `https://maps.apple.com/?${params.toString()}`;
}
function normalizeTravelMode(mode) {
  const allowed = ['driving', 'walking', 'bicycling', 'transit'];
  return allowed.includes(mode) ? mode : 'driving';
}

function mapAppleDirectionFlag(mode) {
  switch (mode) {
    case 'walking': return 'w';
    case 'transit': return 'r';
    default: return 'd';
  }
}

function toLatLngString(stop) {
  return `${Number(stop.lat).toFixed(6)},${Number(stop.lng).toFixed(6)}`;
}

function persistRoutes() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.routes));
}

function loadRoutes() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function estimateStopsDistance(stops) {
  let km = 0;
  for (let i = 1; i < stops.length; i++) {
    km += distanceInKm(stops[i - 1].lat, stops[i - 1].lng, stops[i].lat, stops[i].lng);
  }
  return km;
}

function distanceInKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRad(value) { return value * Math.PI / 180; }

function escapeHtml(str) {
  return String(str).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
}

function clearMarkers() {
  state.markers.forEach(marker => marker.remove());
  state.markers = [];
}

function clearRouteLayers() {
  state.routeLayers.forEach(layer => layer.remove());
  state.routeLayers = [];
}

function makeCurrentRouteSnapshot() {
  return {
    name: els.routeName.value.trim() || 'Ruta sin nombre',
    description: els.routeDescription.value.trim(),
    travelMode: els.travelMode.value,
    routingProfile: els.routingProfile.value,
    source: state.lastImportedSource,
    stops: structuredClone(state.stops)
  };
}

function syncHashWithCurrentRoute() {
  const route = makeCurrentRouteSnapshot();
  if (!route.stops.length) return;
  history.replaceState(null, '', `#route=${encodeRoute(route)}`);
}

function buildShareUrl(route) {
  return `${location.origin}${location.pathname}#route=${encodeRoute(route)}`;
}

function encodeRoute(route) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(route))));
}

function readRouteFromHash() {
  const match = location.hash.match(/route=([^&]+)/);
  if (!match) return null;
  try {
    return JSON.parse(decodeURIComponent(escape(atob(match[1]))));
  } catch {
    return null;
  }
}

async function writeToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
