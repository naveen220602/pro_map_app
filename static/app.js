// =============================================================
//  PRO MAP EXPLORER - ENHANCED WITH PREMIUM CARD DESIGN
// =============================================================
let userRequestedSearch = false;
let userRequestedReset = false;

// ---- MAP INIT ----
let map = L.map('map', {
    crs: L.CRS.Simple,
    minZoom: -2,
    maxZoom: 4,
    zoomSnap: 0.1
});

// Force Crosshair CSS
const styleSheet = document.createElement("style");
styleSheet.innerText = `
    .drawing-active, .drawing-active .leaflet-interactive, .drawing-active .leaflet-grab { cursor: crosshair !important; }
`;
document.head.appendChild(styleSheet);

let zoneLayers = L.featureGroup().addTo(map); 
let currentRegion = "Kanto";
let overviewLayer = null;
let zonesList = [];
let zoneCoords = {}; 
let zoneCache = {};
let selectedZoneName = null;

// --- STATE ---
let editMode = true; 
let drawingMode = 'rectangle';
let isDrawingRect = false;
let rectStartLatLng = null;
let currentRectLayer = null;
let isDrawingPoly = false;
let polyPoints = []; 
let currentPolyLayer = null;

let REGION_SIZES = {};

async function loadRegionSizes() {
    const res = await fetch("/api/region_config");
    REGION_SIZES = await res.json();
}


// ------------------------ HELPERS ----------------------------
function showSpinner() {
    const c = document.getElementById("cardsContainer");
    if(c) c.innerHTML = `<div class="empty-state"><div class="loader"></div><div style="margin-top: 10px;">Loading...</div></div>`;
}

async function fetchZones() {
    const res = await fetch("/api/zones");
    zonesList = await res.json();
}

async function fetchZoneCoords() {
    const res = await fetch("/api/zone_coords");
    zoneCoords = await res.json();
}

function loadOverview(region) {
    if (overviewLayer) map.removeLayer(overviewLayer);
    
    const regionConfig = REGION_SIZES[region];
    if (!regionConfig) {
        console.error(`Region ${region} not found in REGION_SIZES`);
        return;
    }
    
    const url = "/static/overviews/" + regionConfig.image;   // ✅ CORRECT
    const { w, h } = regionConfig;
    const bounds = [[0, 0], [h, w]];
    overviewLayer = L.imageOverlay(url, bounds).addTo(map);
    map.setMaxBounds(bounds);
    map.fitBounds(bounds);
    if (region === "Johto") {
    map.setZoom(map.getZoom() + 0.125);
    }

}

// ------------------------ RENDER ZONES ----------------------------
function renderZones(visibleZones = null) {
    zoneLayers.clearLayers();
    const entries = Object.entries(zoneCoords)
        .filter(([z, c]) => c.region === currentRegion)
        .sort((a, b) => a[0].localeCompare(b[0]));

    entries.forEach(([zone, coord]) => {
        if (!coord.polygon) return;
        if (Array.isArray(visibleZones) && !visibleZones.includes(zone)) return;

        let latlngs;
        const projectRing = (ring) => ring.map(p => map.unproject([p[0], p[1]], map.getMaxZoom()));

        if (Array.isArray(coord.polygon[0][0])) {
            latlngs = coord.polygon.map(ring => projectRing(ring)); 
        } else {
            latlngs = projectRing(coord.polygon); 
        }

        const isSelected = zone === selectedZoneName;
        const polygon = L.polygon(latlngs, {
            color: isSelected ? '#ff7043' : '#333', 
            fillColor: isSelected ? '#ff7043' : '#ffd54f', 
            fillOpacity: isSelected ? 0.35 : 0.25,
            weight: isSelected ? 3 : 2,
            opacity: 0.85
        });

        polygon.bindTooltip(zone, { sticky: true, opacity: 0.8, direction: 'top' });
        
        polygon.on("click", (e) => {
            L.DomEvent.stopPropagation(e);
            selectedZoneName = zone;
            const zoneInput = document.getElementById("zoneInput");
            if (zoneInput) { zoneInput.value = zone; updateDeleteButtonState(); }
            renderZones(visibleZones); 
            onZoneClick(zone); 
            resetDrawingState();
        });

        zoneLayers.addLayer(polygon);
    });
}

async function onZoneClick(zone) {
    showSpinner();

    userRequestedSearch = true;  // <-- IMPORTANT

    if (zoneCache[zone]) { 
        renderCards(zoneCache[zone]); 
        return; 
    }

    try {
        const res = await fetch(`/api/pokemon_by_zone?zone=${encodeURIComponent(zone)}`);
        zoneCache[zone] = await res.json();
        renderCards(zoneCache[zone]);
    } catch (e) { 
        console.error(e); 
    }
}

// ------------------------ CUSTOM SCROLL ENGINE ----------------------------
function customSmoothScrollSidebar(container, targetY, duration = 600, easing = "easeOutCubic") {
    const easings = {
        linear: t => t,
        easeInQuad: t => t * t,
        easeOutQuad: t => t * (2 - t),
        easeOutCubic: t => (--t) * t * t + 1,
        easeInOutQuad: t => t < 0.5 ? 2*t*t : -1 + (4 - 2*t)*t
    };

    const startY = container.scrollTop;
    const diff = targetY - startY;
    let start;

    function step(timestamp) {
        if (!start) start = timestamp;
        const time = timestamp - start;
        const progress = Math.min(time / duration, 1);
        const eased = easings[easing](progress);

        container.scrollTop = startY + diff * eased;

        if (progress < 1) requestAnimationFrame(step);
    }

    requestAnimationFrame(step);
}


// ------------------------ RENDER CARDS (PREMIUM DESIGN) ----------------------------
function renderCards(rows) {
    const container = document.getElementById("cardsContainer");
    if (!container) return;

    container.innerHTML = "";
    if (!rows || rows.length === 0) {
        container.innerHTML = `<div class="empty-state"><div style="padding:12px;color:#9fb0c8;">No Pokémon found.</div></div>`;
        return;
    }

    const grouped = {};
    rows.forEach(r => {
        if (!grouped[r.Zone]) grouped[r.Zone] = [];
        grouped[r.Zone].push(r);
    });

    Object.keys(grouped).forEach((zoneName, zoneIndex) => {
        const header = document.createElement("div");
        header.className = "zone-header";
        header.textContent = zoneName;
        header.style.animationDelay = `${zoneIndex * 0.1}s`;
        container.appendChild(header);

        grouped[zoneName].forEach((r, cardIndex) => {
            const card = document.createElement("div");
            card.className = "card";
            card.style.animationDelay = `${(zoneIndex * 0.1) + (cardIndex * 0.05)}s`;

            // Time Bar
            const timeBarHTML = `
                <div class="time-bar">
                    ${r.Morning ? '<div class="time-segment morning"></div>' : ''}
                    ${r.Day ? '<div class="time-segment day"></div>' : ''}
                    ${r.Night ? '<div class="time-segment night"></div>' : ''}
                </div>
            `;

            // EV Yields
            let evYields = [];
            const getEv = (key, suffix) => {
                const val = parseInt(r[key]) || 0;
                if (val > 0) evYields.push(`${val} ${suffix}`);
            };

            getEv('HP', 'HP');
            getEv('Attack', 'Atk');
            getEv('Defense', 'Def');
            getEv('SpAttack', 'SpAtk');
            getEv('SpDefense', 'SpDef');
            getEv('Speed', 'Spe');

            const evText = evYields.length > 0 ? evYields.join(', ') : 'None';

            // Spawn Text - Thoroughly clean brackets from SpawnType itself
            let spawnText = (r.SpawnType || 'Unknown').toString().trim();
            
            // Remove ALL empty brackets from the spawn type (handles "Land ( )" case)
            spawnText = spawnText.replace(/\s*\(\s*\)/g, '').trim();
            
            // Also remove brackets with whitespace only
            spawnText = spawnText.replace(/\s*\(\s+\)/g, '').trim();
            
            // Now check if we need to ADD rod information
            const rodReq = (r.RodRequired || '').toString().trim();
            const hasValidRod = rodReq && 
                rodReq !== "" && 
                rodReq !== "()" &&
                !["no", "none", "null", "undefined", "n/a", "-"].includes(rodReq.toLowerCase());
            
            // Only add rod info if it's meaningful AND spawn type is fishing-related
            if (hasValidRod && (spawnText.toLowerCase().includes('fish') || spawnText.toLowerCase().includes('surf'))) {
                spawnText += ` (${rodReq})`;
            }

            // Rarity
            const rarityText = r.Rarity || "Unknown";
            const rarityClass = `rarity-${rarityText.toLowerCase()}`;

            // Card HTML with Premium Design
            card.innerHTML = `
                ${timeBarHTML}
                <div class="card-content">
                    <div class="card-main">
                        <div class="poke-img-container">
                            <img src="/static/sprites/ani/${r.Name.toLowerCase().replace(/[^a-z0-9]/g, '')}.gif"
                                alt="${r.Name}"
                                class="pokemon-img">

                        </div>
                        <div class="poke-info">
                            <div class="poke-name">${r.Name}</div>
                            <div class="poke-level">
                                <span>Lvl ${r.Min_lvl}-${r.Max_lvl}</span>
                                <span class="rarity-badge ${rarityClass}">${rarityText}</span>
                            </div>
                            <div class="poke-stats">
                                <div class="stat-item">
                                    <span class="stat-label">Spawn:</span>
                                    <span class="stat-value">${spawnText}</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-label">EXP:</span>
                                    <span class="stat-value">${r.ExpGiven || 0}</span>
                                </div>
                                <div class="stat-item ev-yield">
                                    <span class="stat-label">EV Yield:</span>
                                    <span class="stat-value">${evText}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            // Mouse tracking for glow effect
            card.addEventListener('mousemove', (e) => {
                const rect = card.getBoundingClientRect();
                const x = ((e.clientX - rect.left) / rect.width) * 100;
                const y = ((e.clientY - rect.top) / rect.height) * 100;
                card.style.setProperty('--mouse-x', `${x}%`);
                card.style.setProperty('--mouse-y', `${y}%`);
            });

            // Click Card → Filter Like Search
            card.onclick = () => {
                const pokeName = r.Name.toLowerCase();
                fetch(`/api/pokemon?q=${encodeURIComponent(pokeName)}&region=${currentRegion}`)
                    .then(res => res.json())
                    .then(rows2 => {
                        const zonesPresent = [...new Set(rows2.map(x => x.Zone))];
                        renderZones(zonesPresent);
                        renderCards(rows2);
                    });
            };

            container.appendChild(card);
        });
    });
    // Auto-scroll ONLY using custom engine
if (userRequestedSearch) {
    const cards = document.getElementById("cardsContainer");
    const sidebar = document.getElementById("sidebar");

    const target = cards.offsetTop - 10;
    const current = sidebar.scrollTop;

    const distance = Math.abs(target - current);

    // Only scroll if distance is meaningful
    if (distance > 50) {
        customSmoothScrollSidebar(sidebar, target, 700, "easeOutCubic");
    }

    userRequestedSearch = false;
}
// --- Map uploader UI handlers ---
(function () {
  const drop = document.getElementById('drop-zone');
  const input = document.getElementById('map-file-input');
  const regionInput = document.getElementById('map-region-name');
  const btn = document.getElementById('map-upload-btn');
  const status = document.getElementById('map-upload-status');

  // helper: show status
  function setStatus(txt, ok = true) {
    status.style.color = ok ? '#aee' : '#f88';
    status.textContent = txt;
  }

  // click opens file dialog
  drop.addEventListener('click', () => input.click());

  // drag styling
  ['dragenter','dragover'].forEach(ev => {
    drop.addEventListener(ev, (e) => {
      e.preventDefault();
      e.stopPropagation();
      drop.style.background = 'rgba(0,200,255,0.06)';
    });
  });
  ['dragleave','drop'].forEach(ev => {
    drop.addEventListener(ev, (e) => {
      e.preventDefault();
      e.stopPropagation();
      drop.style.background = 'transparent';
    });
  });

  // handle file drop
  drop.addEventListener('drop', (e) => {
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFileSelected(file);
  });

  // handle file via input
  input.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleFileSelected(file);
  });

  // shared handler
  let selectedFile = null;
  function handleFileSelected(file) {
    if (!file.type.startsWith('image/')) {
      setStatus('Please provide a PNG or JPG image.', false);
      return;
    }
    selectedFile = file;
    setStatus(`Selected: ${file.name} (${Math.round(file.size/1024)} KB)`);
  }

  // upload button
  btn.addEventListener('click', async () => {
    const region = (regionInput.value || '').trim();
    if (!region) { setStatus('Type a region name first (e.g. Hoenn).', false); return; }
    if (!selectedFile) { setStatus('Pick or drop an image file first.', false); return; }

    setStatus('Reading image dimensions...');

    // read image to get width/height
    const url = URL.createObjectURL(selectedFile);
    const img = new Image();
    img.onload = async () => {
      const w = img.width;
      const h = img.height;
      URL.revokeObjectURL(url);

      setStatus(`Uploading ${selectedFile.name} (w:${w} h:${h})...`);

      try {
        const form = new FormData();
        form.append('region', region);
        form.append('image', selectedFile, selectedFile.name);
        form.append('w', String(w));
        form.append('h', String(h));

        const res = await fetch('/upload_map', {
          method: 'POST',
          body: form
        });

        const j = await res.json();
        if (!res.ok) {
          setStatus(j.error || 'Upload failed', false);
          return;
        }

        setStatus('Upload successful! Reloading...');
        // reload to pick up new region (simple, safe)
        setTimeout(() => location.reload(), 600);
      } catch (err) {
        console.error(err);
        setStatus('Upload error: ' + (err.message || err), false);
      }
    };

    img.onerror = () => {
      setStatus('Failed to read image file', false);
      URL.revokeObjectURL(url);
    };

    img.src = url;
  });
})();





}

// ------------------------ GLOBAL KEYBIND (AUTO-FOCUS & DRAG TOGGLE) ----------------------------
document.addEventListener("keydown", (e) => {
    const active = document.activeElement;
    const isInput =
        active &&
        (active.tagName === "INPUT" ||
         active.tagName === "SELECT" ||
         active.tagName === "TEXTAREA");

    const isTypingKey =
        (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) ||
        e.key === "/";

    if (!isTypingKey || isInput || e.ctrlKey || e.metaKey || e.altKey) return;

    e.preventDefault();

    // 🔥 CRITICAL FIX
    const pokeSearch = document.getElementById("pokeSearch");
    if (document.activeElement === pokeSearch) {
        pokeSearch.blur();   // stop native typing
    }

    // -----------------------
    // ZONE EDITOR ACTIVE
    // -----------------------
    if (zoneEditorVisible) {
        const zoneInput = document.getElementById("zoneInput");
        if (zoneInput) {
            zoneInput.focus();
            if (e.key !== "/") {
                zoneInput.value = e.key;        // reset
                zoneInput.dispatchEvent(new Event("input"));
            }
        }
        return;
    }

    // -----------------------
    // ZONE EDITOR HIDDEN → POKEMON SEARCH
    // -----------------------
    // -----------------------
    // ZONE EDITOR HIDDEN → POKEMON SEARCH
    // -----------------------
    if (pokeSearch) {
        if (active === pokeSearch) {
            // If the user is already focused on the Pokémon search input,
            // let the key press pass through naturally without interruption.
            // We just need to ensure the search is triggered.
            userRequestedSearch = true; // Still set flag for scroll after search
            return;
        }

        pokeSearch.focus();
        if (e.key !== "/") {
            pokeSearch.value = e.key;          // reset search only if we just focused it
            userRequestedSearch = true;
            pokeSearch.dispatchEvent(new Event("input"));
        }
    }
}); // End of document.addEventListener("keydown", ...);




document.addEventListener('keyup', (e) => {
    if ((e.key === 'Control' || e.metaKey) && (isDrawingRect || isDrawingPoly)) {
        map.dragging.disable();
        setMapCursor('crosshair');
    }
});

// ------------------------ DRAWING LOGIC ----------------------------
function setMapCursor(mode) {
    const container = map.getContainer();
    if (mode === 'crosshair') container.classList.add('drawing-active');
    else container.classList.remove('drawing-active');
}

function resetDrawingState() {
    isDrawingRect = false; rectStartLatLng = null;
    if (currentRectLayer) map.removeLayer(currentRectLayer); currentRectLayer = null;
    isDrawingPoly = false; polyPoints = [];
    if (currentPolyLayer) map.removeLayer(currentPolyLayer); currentPolyLayer = null;

    map.dragging.enable(); 
    setMapCursor('grab');
    
    const startBtn = document.getElementById("startDrawBtn");
    if(startBtn) {
        startBtn.disabled = false;
        startBtn.textContent = (drawingMode === 'rectangle') ? 'Start Draw (Rectangle)' : 'Start Draw (Polygon)';
        startBtn.style.background = ""; 
    }
    const finishBtn = document.getElementById("finishDrawBtn");
    if(finishBtn) finishBtn.disabled = true;
    const cancelBtn = document.getElementById("cancelDrawBtn");
    if(cancelBtn) cancelBtn.disabled = true;
}

function updateDeleteButtonState() {
    const zoneVal = document.getElementById("zoneInput")?.value;
    const delBtn = document.getElementById("deleteZoneBtn");
    if(delBtn) delBtn.disabled = !zoneVal;
}

async function savePolygon(polygon) {
    const zoneInput = document.getElementById("zoneInput");
    const zone = zoneInput.value;
    if (!zone) { alert("Select a zone first!"); return; }
    const region = currentRegion;
    const statusDiv = document.getElementById("cardsContainer");
    const appendMode = document.getElementById("multiZoneToggle").checked;
    const actionText = appendMode ? "Appending to" : "Saving";

    if(statusDiv) statusDiv.innerHTML = `<div class="empty-state"><div style='padding:12px;color:#ffd54f;'>${actionText} ${zone}...</div></div>`;
    
    await fetch("/api/save_coord", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ zone, polygon, region, append: appendMode })
    });

    await fetchZoneCoords();
    renderZones();
    resetDrawingState();
    
    if(statusDiv) statusDiv.innerHTML = `<div class="empty-state"><div style='padding:12px;color:#55ff55;'>${actionText} complete!</div></div>`;

    zoneInput.value = "";          
    zoneInput.focus();             
    updateDeleteButtonState();     
    selectedZoneName = null;       
}

async function deleteZone() {
    const zone = document.getElementById("zoneInput").value;
    if (!zone || !confirm(`Delete zone: ${zone}?`)) return;
    await fetch("/api/delete_zone", { method: "POST", body: JSON.stringify({ zone }), headers: { "Content-Type": "application/json" } });
    document.getElementById("zoneInput").value = ""; 
    await fetchZoneCoords();
    renderZones();
    resetDrawingState();
}

// --- MAP EVENTS ---
map.on('mousedown', (e) => {
    if (e.originalEvent.ctrlKey || e.originalEvent.metaKey) return; 
    if (!editMode || drawingMode !== 'rectangle' || !isDrawingRect) return;
    map.dragging.disable();
    rectStartLatLng = e.latlng;
    currentRectLayer = L.rectangle([rectStartLatLng, rectStartLatLng], { color: "#66c8ff", weight: 1 }).addTo(map);
});

map.on('mousemove', (e) => {
    if (!isDrawingRect || !currentRectLayer) return;
    currentRectLayer.setBounds(L.latLngBounds(rectStartLatLng, e.latlng));
});

map.on('mouseup', async (e) => {
    if (!isDrawingRect || !currentRectLayer) return;
    map.dragging.enable(); 
    const bounds = currentRectLayer.getBounds();
    const tl = map.project(bounds.getNorthWest(), map.getMaxZoom());
    const br = map.project(bounds.getSouthEast(), map.getMaxZoom());
    const polygon = [
        [Math.round(tl.x), Math.round(tl.y)],
        [Math.round(br.x), Math.round(tl.y)],
        [Math.round(br.x), Math.round(br.y)],
        [Math.round(tl.x), Math.round(br.y)]
    ];
    await savePolygon(polygon);
});

map.on('click', (e) => {
    if (e.originalEvent.ctrlKey || e.originalEvent.metaKey) return; 
    if (!editMode || drawingMode !== 'polygon' || !isDrawingPoly) return;
    const pix = map.project(e.latlng, map.getMaxZoom());
    polyPoints.push([Math.round(pix.x), Math.round(pix.y)]);
    if (currentPolyLayer) map.removeLayer(currentPolyLayer);
    currentPolyLayer = L.featureGroup().addTo(map);
    const latlngs = polyPoints.map(p => map.unproject(p, map.getMaxZoom()));
    if (latlngs.length > 0) {
        L.polygon(latlngs, {color: '#ff7043', dashArray: '5,5', weight: 2}).addTo(currentPolyLayer);
        latlngs.forEach(p => L.circleMarker(p, {radius:3, color:'#ff7043', fillColor:'#fff', fillOpacity:1}).addTo(currentPolyLayer));
    }
    document.getElementById("finishDrawBtn").disabled = polyPoints.length < 3;
});

// --- UI CONTROL ---
function createEditorControl() {
    const el = document.createElement("div");
    el.id = "zoneEditorContainer";
    el.style.cssText = "padding:14px; background:rgba(10,14,26,0.95); backdrop-filter:blur(10px); color:white; border-radius:10px; min-width:260px; border:2px solid rgba(0,200,255,0.3); box-shadow:0 8px 32px rgba(0,0,0,0.6);";
    L.DomEvent.disableClickPropagation(el);

    el.innerHTML = `
        <div style="font-weight:bold;margin-bottom:10px;color:#00ffff;font-size:15px;letter-spacing:1px;">ZONE EDITOR</div>
        
        <div style="margin-bottom:10px; position:relative;">
            <input type="text" id="zoneInput" autocomplete="off" placeholder="Type to search..." 
                   style="width:100%; padding:8px; border-radius:6px; border:2px solid rgba(0,200,255,0.3); 
                          background:rgba(15,20,35,0.9); color:#e6eef6; font-family:'Rajdhani',sans-serif;">
            <div id="suggestions" class="suggestions-list"></div>
        </div>
        
        <div style="margin-bottom:10px; display:flex; align-items:center;">
             <input type="checkbox" id="multiZoneToggle" style="margin-right:8px;">
             <label for="multiZoneToggle" style="font-size:13px; cursor:pointer; color:#9fb0c8;">Multi-Area (Append)</label>
        </div>

        <div style="margin-bottom:12px; display:flex; gap:12px; font-size:13px;">
            <label style="cursor:pointer; color:#9fb0c8;"><input type="radio" name="dMode" value="rectangle" checked style="margin-right:4px;"> Rectangle</label>
            <label style="cursor:pointer; color:#9fb0c8;"><input type="radio" name="dMode" value="polygon" style="margin-right:4px;"> Polygon</label>
        </div>

        <div style="display:flex; gap:8px; margin-bottom:8px;">
             <button id="startDrawBtn" style="flex:1; padding:8px; cursor:pointer; background:linear-gradient(135deg,#00a8ff,#0077cc); 
                     border:2px solid rgba(0,200,255,0.5); color:white; border-radius:6px; font-weight:700; font-family:'Rajdhani',sans-serif;">
                 Start Draw
             </button>
             <button id="deleteZoneBtn" disabled style="width:60px; padding:8px; cursor:pointer; background:linear-gradient(135deg,#c62828,#b71c1c); 
                     color:white; border:2px solid #ff4444; border-radius:6px; font-weight:bold; font-family:'Rajdhani',sans-serif;">
                 Del
             </button>
        </div>
        
        <div id="polyControls" style="display:none; gap:8px; margin-top:8px;">
            <button id="finishDrawBtn" disabled style="background:linear-gradient(135deg,#ff7043,#f4511e);flex:1;cursor:pointer;
                    border:2px solid #ff7043;padding:8px;color:white;font-weight:bold;border-radius:6px;font-family:'Rajdhani',sans-serif;">
                Save Poly
            </button>
            <button id="cancelDrawBtn" disabled style="background:#2b2d30;flex:1;cursor:pointer;border:2px solid #555;
                    padding:8px;color:white;border-radius:6px;font-family:'Rajdhani',sans-serif;">
                Cancel
            </button>
        </div>
    `;

    const input = el.querySelector("#zoneInput");
    const list = el.querySelector("#suggestions");
    
    const filterZones = () => {
        const val = input.value.toLowerCase();
        list.innerHTML = "";
        if (!val) { list.style.display = "none"; return; }
        const matches = zonesList.filter(z => z.toLowerCase().includes(val)).sort((a, b) => {
            const al = a.toLowerCase(), bl = b.toLowerCase();
            if (al === val) return -1; if (bl === val) return 1;
            return a.localeCompare(b);
        });
        if (matches.length > 0) {
            list.style.display = "block";
            matches.slice(0, 50).forEach(z => {
                const item = document.createElement("div");
                item.className = "suggestion-item";
                if(z.toLowerCase() === val) item.classList.add("highlight");
                item.innerText = z;
                item.onclick = () => { selectZone(z); };
                list.appendChild(item);
            });
        } else { list.style.display = "none"; }
    };

    const selectZone = (zoneName) => {
        input.value = zoneName;
        list.style.display = "none";
        updateDeleteButtonState();
        const startBtn = el.querySelector("#startDrawBtn");
        if(startBtn) {
            startBtn.click(); 
            input.blur(); 
        }
    };

    input.oninput = () => { filterZones(); updateDeleteButtonState(); };
    input.onfocus = () => filterZones();
    
    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            const firstOption = list.querySelector(".suggestion-item");
            if (firstOption) firstOption.click();
        }
    });

    document.addEventListener("click", (e) => { if(e.target !== input && e.target !== list) list.style.display = "none"; });

    el.querySelector("#deleteZoneBtn").onclick = deleteZone;
    el.querySelector("#finishDrawBtn").onclick = () => { if(polyPoints.length >= 3) savePolygon(polyPoints); };
    el.querySelector("#cancelDrawBtn").onclick = resetDrawingState;

    el.querySelector("#startDrawBtn").onclick = () => {
        if(!input.value) { alert("Select a zone first!"); return; }
        resetDrawingState(); 
        if (drawingMode === 'rectangle') {
            isDrawingRect = true;
            document.getElementById("startDrawBtn").disabled = true;
            setMapCursor('crosshair'); 
        } else {
            isDrawingPoly = true;
            el.querySelector("#polyControls").style.display = 'flex';
            document.getElementById("cancelDrawBtn").disabled = false;
            setMapCursor('crosshair');
        }
    };

    el.querySelectorAll('input[name="dMode"]').forEach(r => r.onchange = () => {
        resetDrawingState();
        drawingMode = r.value;
        el.querySelector("#polyControls").style.display = (drawingMode === 'polygon') ? 'flex' : 'none';
    });

    return el;
}

// ------------------------ UI INIT ----------------------------
async function performGlobalFilter() {
    const searchVal = document.getElementById("pokeSearch").value.trim();
    const region = document.getElementById("regionSelect").value;
    const timeVal = document.getElementById("timeSelect").value;
    const strict = document.getElementById("strictMode").checked;
    const rarityVal = document.getElementById("raritySelect").value;
    const evFilter = document.getElementById("evSelect").value;
    const sortVal = document.getElementById("sortSelect").value;

    showSpinner();

    const params = new URLSearchParams();
    if (searchVal) params.set("q", searchVal);
    if (region) params.set("region", region);
    if (timeVal && timeVal !== "all") {
        const map = { morning:"Morning", day:"Day", night:"Night" };
        params.set("time", map[timeVal.toLowerCase()] || timeVal);
        if (strict) params.set("strict", "true");
    }
    if (evFilter) params.set("ev", evFilter);
    if (rarityVal) params.append("rarity", rarityVal);

    try {
        const res = await fetch("/api/pokemon?" + params.toString());
        let rows = await res.json();

        if (sortVal !== "default") {
            if (sortVal === "ev_desc") {
                rows.sort((a,b) => (b.TotalEV || 0) - (a.TotalEV || 0));
            }
            else if (sortVal === "ev_asc") {
                rows.sort((a,b) => (a.TotalEV || 0) - (b.TotalEV || 0));
            }
            else if (sortVal === "stat_desc") {
                const statMap = {
                    hp:"HP", attack:"Attack", defense:"Defense",
                    spattack:"SpAttack", spdefense:"SpDefense", speed:"Speed"
                };
                const statKey = evFilter ? statMap[evFilter.toLowerCase()] : null;
                if (statKey)
                    rows.sort((a,b) => (b[statKey] || 0) - (a[statKey] || 0));
                else
                    rows.sort((a,b) => (b.TotalEV || 0) - (a.TotalEV || 0));
            }
        }

        const zonesPresent = [...new Set(rows.map(x => x.Zone))];
        selectedZoneName = null;
        renderZones(zonesPresent);
        renderCards(rows);
    } catch (err) {
        console.error("Filter error:", err);
    }
}

document.getElementById("applyFilter").onclick = () => {
    userRequestedSearch = true;
    userRequestedReset = false;
    performGlobalFilter();
};



// ---------------- SMART SEARCH FOR POKÉMON (Zone Editor Inspired) ----------------
const pokeInput = document.getElementById("pokeSearch");
const pokeSug = document.getElementById("pokeSuggestions");

// Load all Pokémon names once
let allPokemonNames = [];
fetch("/api/pokemon?q=")
    .then(res => res.json())
    .then(rows => {
        allPokemonNames = [...new Set(rows.map(r => r.Name))].sort();
    });

function filterPokemon() {
    const val = pokeInput.value.toLowerCase();
    pokeSug.innerHTML = "";

    if (!val) { 
        pokeSug.style.display = "none"; 
        return; 
    }

    // same logic as zone editor
    const matches = allPokemonNames
        .filter(p => p.toLowerCase().includes(val))
        .sort((a, b) => {
            const al = a.toLowerCase(), bl = b.toLowerCase();
            if (al === val) return -1;
            if (bl === val) return 1;
            return a.localeCompare(b);
        });

    if (matches.length === 0) {
        pokeSug.style.display = "none";
        return;
    }

    pokeSug.style.display = "block";

    matches.slice(0, 50).forEach(name => {
        const item = document.createElement("div");
        item.className = "suggestion-item";
        if (name.toLowerCase() === val) item.classList.add("highlight");
        item.innerText = name;

        item.onclick = () => {
            pokeInput.value = name;
            pokeSug.style.display = "none";
            performGlobalFilter();
        };

        pokeSug.appendChild(item);
    });
}

pokeInput.addEventListener("input", filterPokemon);

// ENTER → pick first suggestion (same as zone editor)
pokeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();

        userRequestedSearch = true; // Sets the scroll flag

        const first = pokeSug.querySelector(".suggestion-item");
        if (first) {
            pokeInput.value = first.innerText;
            pokeSug.style.display = "none";
        }
        
        // Run the search
        performGlobalFilter();

        // --- NEW LINE ---
        // This highlights the text so your next keystroke overwrites it!
        pokeInput.select(); 
    }
});


// clicking outside → hide list
document.addEventListener("click", (e) => {
    if (e.target !== pokeInput && e.target !== pokeSug) {
        pokeSug.style.display = "none";
    }
});


document.getElementById("resetFilter").onclick = resetAllFilters;

function resetAllFilters() {
    // Flags
    userRequestedSearch = false;
    userRequestedReset = true;

    // Reset UI fields
    document.getElementById("pokeSearch").value = "";
    document.getElementById("timeSelect").value = "all";
    document.getElementById("strictMode").checked = false;
    document.getElementById("evSelect").value = "";
    document.getElementById("sortSelect").value = "default";
    document.getElementById("raritySelect").value = "";

    selectedZoneName = null;

    // Clear results so nothing loads
    const cards = document.getElementById("cardsContainer");
    cards.innerHTML = `<div class="empty-state"><div style='padding:12px;color:#9fb0c8;font-size:14px;text-align:center;'>
    Click an area on the map or use the filters above.</div></div>`;

    // DO NOT CALL performGlobalFilter()
    renderZones();
}


// Zone Editor Toggle
let editorControl = null;
let zoneEditorVisible = false;

function showZoneEditor() {
    if (editorControl) return;
    editorControl = L.control({ position: "topleft" });
    editorControl.onAdd = () => {
        const el = createEditorControl();
        L.DomEvent.disableClickPropagation(el);
        return el;
    };
    editorControl.addTo(map);
    zoneEditorVisible = true;
    const btn = document.getElementById("toggleZoneEditorBtn");
    if (btn) btn.textContent = "Hide Zone Editor";
}

function hideZoneEditor() {
    if (!editorControl) return;
    try { editorControl.remove(); } catch (e) {}
    editorControl = null;
    zoneEditorVisible = false;
    const btn = document.getElementById("toggleZoneEditorBtn");
    if (btn) btn.textContent = "Zone Editor";
}


// INIT
(async function init() {
    await loadRegionSizes();
    await fetchZones();
    await fetchZoneCoords();
    loadOverview(currentRegion);
    renderZones();
})();

document.getElementById("regionSelect").addEventListener("change", function () {
    currentRegion = this.value;
    loadOverview(currentRegion);
    renderZones();
});

document.getElementById("toggleZoneEditorBtn").onclick = () => {
    if (zoneEditorVisible) hideZoneEditor();
    else showZoneEditor();
};
document.getElementById("toggleZoneEditorBtn").onclick = () => {
    if (zoneEditorVisible) hideZoneEditor();
    else showZoneEditor();
};

//////////////////////////////////////////////////////
//  DROP ZONE & IMAGE PREVIEW (MATCHES YOUR HTML)
//////////////////////////////////////////////////////

// =======================================================
// REGION MAP UPLOADER
// =======================================================

const dropZone = document.getElementById("region-drop-zone");
const regionFileInput = document.getElementById("region-file-input");
const regionPreview = document.getElementById("region-preview-img");
const uploadBtn = document.getElementById("map-upload-btn");
const uploadStatus = document.getElementById("map-upload-status");
const regionNameInput = document.getElementById("map-region-name");

let uploadedFile = null;

// Prevent browser opening file
["dragover", "drop"].forEach(evt =>
    document.addEventListener(evt, e => e.preventDefault())
);

// drag highlight
dropZone.addEventListener("dragover", () => dropZone.classList.add("drag-hover"));
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-hover"));

dropZone.addEventListener("click", () => regionFileInput.click());

// drop file
dropZone.addEventListener("drop", (e) => {
    dropZone.classList.remove("drag-hover");
    handleFile(e.dataTransfer.files[0]);
});

// manual selection
regionFileInput.addEventListener("change", (e) => {
    handleFile(e.target.files[0]);
});

function handleFile(file) {
    if (!file) return;

    uploadedFile = file;

    const reader = new FileReader();
    reader.onload = (e) => {
        regionPreview.src = e.target.result;
        regionPreview.style.display = "block";
    };
    reader.readAsDataURL(file);
}

uploadBtn.addEventListener("click", async () => {
    if (!uploadedFile) {
        uploadStatus.textContent = "No file selected!";
        return;
    }

    let regionName = regionNameInput.value.trim();
    if (!regionName) {
        uploadStatus.textContent = "Enter region name.";
        return;
    }

    const width = document.getElementById("map-width").value.trim();
    const height = document.getElementById("map-height").value.trim();

    if (!width || !height) {
        uploadStatus.textContent = "Width and height are required.";
        return;
    }

    const formData = new FormData();
    formData.append("file", uploadedFile);
    formData.append("region_name", regionName);
    formData.append("width", width);
    formData.append("height", height);

    uploadStatus.textContent = "Uploading...";

    const res = await fetch("/api/add_region", {
        method: "POST",
        body: formData
    });

    const out = await res.json();

    if (out.error) {
        uploadStatus.textContent = "Error: " + out.error;
    } else {
        uploadStatus.textContent = "Region added!";
        console.log("Saved as:", out.filename);
    }
});
document.addEventListener("DOMContentLoaded", () => {
    const toggleBtn = document.getElementById("toggleAddMapBtn");
    const wrapper = document.getElementById("add-map-wrapper");

    if (!toggleBtn) {
        console.error("toggleAddMapBtn not found in HTML");
        return;
    }
    if (!wrapper) {
        console.error("add-map-wrapper not found in HTML");
        return;
    }

    toggleBtn.addEventListener("click", () => {
        wrapper.style.display =
            wrapper.style.display === "none" ? "block" : "none";
    });
});


