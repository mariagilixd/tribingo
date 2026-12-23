// ============================================================
// TRIBINGO — Lógica principal de mesa para iPad
// ============================================================

(() => {
  const CATEGORIES = window.TRIBINGO_CATEGORIES;
  const PACKS = window.TRIBINGO_PACKS;
  const STORAGE_KEY = 'tribingo_state_v1';
  const RING_CIRCUMFERENCE = 2 * Math.PI * 98; // r=98 -> 615.75

  // ---------- Estado de la aplicación ----------
  const state = {
    phase: 'idle', // idle | spinning | category_ready | playing | time_up | revealed
    side: 'A', // A (Principiantes) | B (Expertos) | K (Niños) | J (Jóvenes)
    timerDuration: 25,
    timerRemaining: 25,
    paused: false,
    mirrorMode: false,
    sfxEnabled: true,
    cloudBaseUrl: '',
    activePacks: PACKS.filter((p) => p.defaultOn).map((p) => p.id),
    savedClassicPacks: null,
    playedIds: [],
    customSongs: [],
    roundNumber: 1,
    wheelAngle: 0,
    currentCategory: null,
    currentSong: null,
    currentResolved: null,
    resolvingSong: false
  };

  let timerRaf = null;
  let timerLastTick = 0;
  let lastWholeSecond = 25;
  let wakeLock = null;
  let spinAnimId = null;

  // ---------- Elementos DOM ----------
  const el = {
    body: document.body,
    deckPill: document.getElementById('deckPill'),
    remainingCount: document.getElementById('remainingCount'),
    roundCount: document.getElementById('roundCount'),
    btnSideA: document.getElementById('btnSideA'),
    btnSideB: document.getElementById('btnSideB'),
    btnSideK: document.getElementById('btnSideK'),
    btnSideJ: document.getElementById('btnSideJ'),
    btnMirror: document.getElementById('btnMirror'),
    btnBingo: document.getElementById('btnBingo'),
    btnQrMobile: document.getElementById('btnQrMobile'),
    btnSettings: document.getElementById('btnSettings'),
    mirrorBar: document.getElementById('mirrorBar'),
    mirrorContent: document.getElementById('mirrorContent'),
    catChip: document.getElementById('catChip'),
    catChipIcon: document.getElementById('catChipIcon'),
    catChipName: document.getElementById('catChipName'),
    catPrompt: document.getElementById('catPrompt'),
    wheelSvg: document.getElementById('wheelSvg'),
    wheelPointer: document.querySelector('.wheel-pointer'),
    discoBallBtn: document.getElementById('discoBallBtn'),
    discoMainLabel: document.getElementById('discoMainLabel'),
    discoSubLabel: document.getElementById('discoSubLabel'),
    timerRingProgress: document.getElementById('timerRingProgress'),
    actionBar: document.getElementById('actionBar'),
    btnSpinAction: document.getElementById('btnSpinAction'),
    btnPlayAction: document.getElementById('btnPlayAction'),
    btnRespin: document.getElementById('btnRespin'),
    btnSkipSong: document.getElementById('btnSkipSong'),
    btnRevealEarly: document.getElementById('btnRevealEarly'),
    btnPauseResume: document.getElementById('btnPauseResume'),
    btnRevealNow: document.getElementById('btnRevealNow'),
    btnReplayClip: document.getElementById('btnReplayClip'),
    legendStrip: document.getElementById('legendStrip'),
    revealOverlay: document.getElementById('revealOverlay'),
    revealCatBar: document.getElementById('revealCatBar'),
    revealCatIcon: document.getElementById('revealCatIcon'),
    revealCatLabel: document.getElementById('revealCatLabel'),
    revealAnswerBig: document.getElementById('revealAnswerBig'),
    revealAnswerDetail: document.getElementById('revealAnswerDetail'),
    revealCover: document.getElementById('revealCover'),
    revealCoverFallback: document.getElementById('revealCoverFallback'),
    revealSongTitle: document.getElementById('revealSongTitle'),
    revealSongArtist: document.getElementById('revealSongArtist'),
    revealSongYear: document.getElementById('revealSongYear'),
    revealSongType: document.getElementById('revealSongType'),
    revealSongPack: document.getElementById('revealSongPack'),
    revealSongSource: document.getElementById('revealSongSource'),
    revealMarkHint: document.getElementById('revealMarkHint'),
    btnListenAgainReveal: document.getElementById('btnListenAgainReveal'),
    btnNextRound: document.getElementById('btnNextRound'),
    bingoOverlay: document.getElementById('bingoOverlay'),
    btnCloseBingo: document.getElementById('btnCloseBingo'),
    btnNewGameAfterBingo: document.getElementById('btnNewGameAfterBingo'),
    qrOverlay: document.getElementById('qrOverlay'),
    qrCodeBox: document.getElementById('qrCodeBox'),
    chkQrFreeCenter: document.getElementById('chkQrFreeCenter'),
    qrUrlText: document.getElementById('qrUrlText'),
    btnCopyQrUrl: document.getElementById('btnCopyQrUrl'),
    btnOpenMobileCard: document.getElementById('btnOpenMobileCard'),
    btnCloseQr: document.getElementById('btnCloseQr'),
    drawerBackdrop: document.getElementById('drawerBackdrop'),
    settingsDrawer: document.getElementById('settingsDrawer'),
    btnCloseDrawer: document.getElementById('btnCloseDrawer'),
    packsList: document.getElementById('packsList'),
    packPresets: document.getElementById('packPresets'),
    timerSegmented: document.getElementById('timerSegmented'),
    chkSfx: document.getElementById('chkSfx'),
    chkMirror: document.getElementById('chkMirror'),
    inputLocalMp3: document.getElementById('inputLocalMp3'),
    inputImportPlaylist: document.getElementById('inputImportPlaylist'),
    inputCloudBase: document.getElementById('inputCloudBase'),
    btnSaveCloudBase: document.getElementById('btnSaveCloudBase'),
    customSongsStatus: document.getElementById('customSongsStatus'),
    btnResetPlayed: document.getElementById('btnResetPlayed'),
    btnClearCustom: document.getElementById('btnClearCustom'),
    toast: document.getElementById('toast'),
    confettiCanvas: document.getElementById('confettiCanvas')
  };

  // ---------- Persistencia ----------
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (['A', 'B', 'K', 'J'].includes(saved.side)) state.side = saved.side;
      if ([15, 20, 25, 30].includes(saved.timerDuration)) state.timerDuration = saved.timerDuration;
      if (typeof saved.mirrorMode === 'boolean') state.mirrorMode = saved.mirrorMode;
      if (typeof saved.sfxEnabled === 'boolean') state.sfxEnabled = saved.sfxEnabled;
      if (typeof saved.cloudBaseUrl === 'string') state.cloudBaseUrl = saved.cloudBaseUrl;
      const allPackIds = PACKS.map((p) => p.id);
      const savedKnown = Array.isArray(saved.knownPackIds)
        ? saved.knownPackIds
        : ['fiesta_es', 'latino', 'internacional', 'custom'];
      if (Array.isArray(saved.activePacks) && saved.activePacks.length) {
        const validSaved = saved.activePacks.filter((id) => allPackIds.includes(id));
        const newlyAdded = PACKS.filter((p) => p.defaultOn && !savedKnown.includes(p.id)).map((p) => p.id);
        const merged = [...new Set([...validSaved, ...newlyAdded])];
        if (merged.length) state.activePacks = merged;
      }
      if (Array.isArray(saved.savedClassicPacks) && saved.savedClassicPacks.length) {
        state.savedClassicPacks = saved.savedClassicPacks.filter((id) => allPackIds.includes(id));
      }
      if (Array.isArray(saved.playedIds)) state.playedIds = saved.playedIds;
      if (Array.isArray(saved.customSongs)) {
        // Filtrar URLs blob: efímeras de sesiones pasadas
        state.customSongs = saved.customSongs.filter(
          (s) => !s.audioUrl || !s.audioUrl.startsWith('blob:')
        );
      }
      if (typeof saved.roundNumber === 'number' && saved.roundNumber >= 1) state.roundNumber = saved.roundNumber;
    } catch (_) {}
  }

  function saveState() {
    try {
      const persistCustom = state.customSongs.filter(
        (s) => !s.audioUrl || !s.audioUrl.startsWith('blob:')
      );
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          side: state.side,
          timerDuration: state.timerDuration,
          mirrorMode: state.mirrorMode,
          sfxEnabled: state.sfxEnabled,
          cloudBaseUrl: state.cloudBaseUrl,
          activePacks: state.activePacks,
          savedClassicPacks: state.savedClassicPacks,
          knownPackIds: PACKS.map((p) => p.id),
          playedIds: state.playedIds,
          customSongs: persistCustom,
          roundNumber: state.roundNumber
        })
      );
    } catch (_) {}
  }

  // ---------- Utilidades ----------
  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;
  }

  function setThemeColor(hex) {
    document.documentElement.style.setProperty('--active-color', hex);
    document.documentElement.style.setProperty('--active-rgb', hexToRgb(hex));
  }

  let toastTimer = null;
  function showToast(msg, duration = 2800) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), duration);
  }

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch (_) {}
  }

  function getAllSongs() {
    return [...window.DEFAULT_SONGS, ...state.customSongs];
  }

  function getActiveDeck() {
    const all = getAllSongs().filter((s) => state.activePacks.includes(s.pack));
    const playedSet = new Set(state.playedIds);
    const unplayed = all.filter((s) => !playedSet.has(s.id));
    return { all, unplayed };
  }

  function updateDeckStats() {
    const { all, unplayed } = getActiveDeck();
    el.remainingCount.textContent = `${unplayed.length}/${all.length}`;
    el.roundCount.textContent = String(state.roundNumber);
    document.querySelectorAll('.timer-val').forEach((n) => (n.textContent = String(state.timerDuration)));
  }

  function getCategoryInfo(cat) {
    if (state.side === 'B') return cat.sideB;
    if (state.side === 'K') return cat.sideK || cat.sideA;
    if (state.side === 'J') return cat.sideJ || cat.sideB;
    return cat.sideA;
  }

  function detectLanguage(song) {
    if (song.lang === 'es' || song.lang === 'en') return song.lang;
    if (['fiesta_es', 'verbena_rumba', 'latino', 'indie_es'].includes(song.pack)) return 'es';
    if (/[áéíóúüñ¿¡]/i.test(`${song.title} ${song.artist}`)) return 'es';
    return 'en';
  }

  function formatDecade(year) {
    const decade = Math.floor(Number(year) / 10) * 10;
    if (decade >= 2000) return `AÑOS ${decade}`;
    return `AÑOS ${String(decade).slice(2)}`;
  }

  function computeAnswer(song, cat) {
    const year = Number(song.year);

    if (state.side === 'K') {
      switch (cat.id) {
        case 'pink':
          return {
            big: song.type === 'group' ? 'VARIOS / GRUPO' : 'UNA PERSONA (SOLISTA)',
            detail: song.note ? `${song.artist} · ${song.note}` : song.artist
          };
        case 'blue':
          return {
            big: detectLanguage(song) === 'es' ? 'ESPAÑOL 🇪🇸' : 'INGLÉS 🇬🇧',
            detail: `«${song.title}» — ${song.artist}`
          };
        case 'yellow':
          return {
            big: song.note || song.artist,
            detail: `${song.artist} (${year})`
          };
        case 'green':
          return {
            big: '¡RETO SUPERADO! 🎉',
            detail: `Si cantaste o bailaste «${song.title}», ¡marca casilla!`
          };
        case 'purple':
          return {
            big: song.title,
            detail: song.note || song.artist
          };
      }
    } else if (state.side === 'J') {
      switch (cat.id) {
        case 'pink':
          return {
            big: song.artist,
            detail: `Canción: «${song.title}» (${year})`
          };
        case 'blue':
          return {
            big: year < 2022 ? 'ANTES DEL 2022' : '2022 O DESPUÉS',
            detail: `Publicada en ${year}`
          };
        case 'yellow':
          return {
            big: `${year}`,
            detail: `Margen válido (±1 año): ${year - 1} – ${year + 1}`
          };
        case 'green':
          return {
            big: song.type === 'group' ? 'COLABORACIÓN / GRUPO' : 'SOLISTA',
            detail: song.note ? `${song.artist} · ${song.note}` : song.artist
          };
        case 'purple':
          return {
            big: song.title,
            detail: `Interpretada por ${song.artist} (${year})`
          };
      }
    } else if (state.side === 'A') {
      switch (cat.id) {
        case 'pink':
          return {
            big: song.type === 'group' ? 'GRUPO / DÚO' : 'SOLISTA',
            detail: song.note ? `${song.artist} · ${song.note}` : song.artist
          };
        case 'blue':
          return {
            big: year < 2000 ? 'ANTES DEL 2000' : '2000 O DESPUÉS',
            detail: `Publicada en ${year}`
          };
        case 'yellow':
          return {
            big: formatDecade(year),
            detail: `Publicada en ${year}`
          };
        case 'green':
          return {
            big: `${year}`,
            detail: `Margen válido (±4 años): ${year - 4} – ${year + 4}`
          };
        case 'purple':
          return {
            big: song.artist,
            detail: `Canción: «${song.title}» (${year})`
          };
      }
    } else {
      switch (cat.id) {
        case 'pink':
          return {
            big: song.artist,
            detail: `Canción: «${song.title}» (${year})`
          };
        case 'blue':
          return {
            big: `${year}`,
            detail: `Año exacto de lanzamiento`
          };
        case 'yellow':
          return {
            big: `${year}`,
            detail: `Margen válido (±2 años): ${year - 2} – ${year + 2}`
          };
        case 'green':
          return {
            big: formatDecade(year),
            detail: `Publicada en ${year}`
          };
        case 'purple':
          return {
            big: song.title,
            detail: `Interpretada por ${song.artist} (${year})`
          };
      }
    }
    return { big: song.title, detail: `${song.artist} (${year})` };
  }

  // ---------- Render de Ruleta SVG ----------
  function renderWheel() {
    const svg = el.wheelSvg;
    const cx = 250;
    const cy = 250;
    const r = 244;
    const sliceAngle = 360 / CATEGORIES.length; // 72°

    let html = `
      <defs>
        <radialGradient id="wheelSheen" cx="50%" cy="50%" r="50%">
          <stop offset="55%" stop-color="rgba(255,255,255,0)" />
          <stop offset="100%" stop-color="rgba(0,0,0,0.34)" />
        </radialGradient>
      </defs>
    `;

    CATEGORIES.forEach((cat, i) => {
      // Slice 0 centered at -90° (top) -> from -126° to -54°
      const startDeg = i * sliceAngle - 90 - sliceAngle / 2;
      const endDeg = startDeg + sliceAngle;
      const startRad = (startDeg * Math.PI) / 180;
      const endRad = (endDeg * Math.PI) / 180;

      const x1 = cx + r * Math.cos(startRad);
      const y1 = cy + r * Math.sin(startRad);
      const x2 = cx + r * Math.cos(endRad);
      const y2 = cy + r * Math.sin(endRad);

      const midDeg = startDeg + sliceAngle / 2;
      const midRad = (midDeg * Math.PI) / 180;

      // Posición del icono y texto dentro del gajo
      const iconR = 192;
      const labelR = 152;
      const ix = cx + iconR * Math.cos(midRad);
      const iy = cy + iconR * Math.sin(midRad);
      const lx = cx + labelR * Math.cos(midRad);
      const ly = cy + labelR * Math.sin(midRad);

      const info = getCategoryInfo(cat);
      const rotText = midDeg + 90;

      // Separar texto en 2 líneas cortas si hace falta
      const words = info.short.split(' ');
      let line1 = info.short;
      let line2 = '';
      if (words.length >= 2 && info.short.length > 10) {
        const splitIdx = Math.ceil(words.length / 2);
        line1 = words.slice(0, splitIdx).join(' ');
        line2 = words.slice(splitIdx).join(' ');
      }

      const textColor = cat.id === 'yellow' || cat.id === 'green' || cat.id === 'blue' ? '#090714' : '#ffffff';

      html += `
        <g data-cat="${cat.id}">
          <path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z"
                fill="${cat.hex}" stroke="#090714" stroke-width="5" />
          <text x="${ix.toFixed(1)}" y="${iy.toFixed(1)}"
                text-anchor="middle" dominant-baseline="central"
                font-size="30"
                transform="rotate(${rotText}, ${ix.toFixed(1)}, ${iy.toFixed(1)})">${cat.icon}</text>
          <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}"
                text-anchor="middle" dominant-baseline="central"
                fill="${textColor}" font-weight="900" font-size="16" font-family="Outfit, sans-serif"
                transform="rotate(${rotText}, ${lx.toFixed(1)}, ${ly.toFixed(1)})">
            <tspan x="${lx.toFixed(1)}" dy="${line2 ? '-0.45em' : '0'}">${line1}</tspan>
            ${line2 ? `<tspan x="${lx.toFixed(1)}" dy="1.15em">${line2}</tspan>` : ''}
          </text>
        </g>
      `;

      // Remache luminoso en el borde exterior entre gajos
      const pegX = cx + (r - 10) * Math.cos(startRad);
      const pegY = cy + (r - 10) * Math.sin(startRad);
      html += `<circle cx="${pegX.toFixed(1)}" cy="${pegY.toFixed(1)}" r="5" fill="#ffffff" stroke="#090714" stroke-width="2" />`;
    });

    html += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#wheelSheen)" pointer-events="none" />`;
    svg.innerHTML = html;
    svg.style.transform = `rotate(${state.wheelAngle}deg)`;
  }

  function renderLegend() {
    el.legendStrip.innerHTML = CATEGORIES.map((cat) => {
      const info = getCategoryInfo(cat);
      const isActive = state.currentCategory && state.currentCategory.id === cat.id;
      return `
        <div class="legend-item ${isActive ? 'active' : ''}" data-cat="${cat.id}">
          <span class="legend-swatch" style="background:${cat.hex}; box-shadow:0 0 10px ${cat.hex};"></span>
          <span>${cat.icon} ${info.short}</span>
        </div>
      `;
    }).join('');
  }

  function setMirrorContent(mainText, subText = '') {
    if (!mainText) {
      el.mirrorBar.classList.remove('has-content');
      el.mirrorContent.innerHTML = '';
      return;
    }
    el.mirrorContent.innerHTML = `
      <div>${mainText}</div>
      ${subText ? `<span class="mirror-sub">${subText}</span>` : ''}
    `;
    el.mirrorBar.classList.add('has-content');
  }

  // ---------- Sincronización de UI por Fase ----------
  function setPhase(nextPhase) {
    state.phase = nextPhase;
    el.body.setAttribute('data-state', nextPhase);
    el.body.classList.remove('urgent-timer');

    // Mostrar solo el grupo de botones de esta fase
    el.actionBar.querySelectorAll('.action-group').forEach((g) => {
      g.classList.toggle('hidden', g.getAttribute('data-for') !== nextPhase);
    });

    if (nextPhase === 'idle') {
      el.revealOverlay.classList.add('hidden');
      setRingProgress(1);
      el.discoMainLabel.textContent = 'GIRAR';
      el.discoSubLabel.textContent = 'Toca o desliza';
      el.catChipIcon.textContent = '🪩';
      el.catChipName.textContent = 'LISTO PARA GIRAR';
      el.catPrompt.textContent = 'Gira la bola de discoteca para sortear la categoría de esta ronda';
      setMirrorContent('');
      renderLegend();
    } else if (nextPhase === 'spinning') {
      el.revealOverlay.classList.add('hidden');
      setRingProgress(1);
      el.discoMainLabel.textContent = '🪩';
      el.discoSubLabel.textContent = 'Girando…';
      el.catChipIcon.textContent = '✨';
      el.catChipName.textContent = 'SORTEANDO CATEGORÍA…';
      el.catPrompt.textContent = 'Preparando canción sin spoilers…';
      setMirrorContent('');
    } else if (nextPhase === 'category_ready') {
      const cat = state.currentCategory;
      const info = getCategoryInfo(cat);
      setThemeColor(cat.hex);
      setRingProgress(1);
      el.catChipIcon.textContent = cat.icon;
      el.catChipName.textContent = `${cat.name.toUpperCase()} · ${info.title.toUpperCase()}`;
      el.catPrompt.textContent = info.prompt;
      el.discoMainLabel.textContent = state.resolvingSong ? '⏳' : '▶ PLAY';
      el.discoSubLabel.textContent = state.resolvingSong
        ? 'Cargando audio…'
        : `Pulsa (${state.timerDuration}s)`;
      setMirrorContent(`${cat.icon} ${cat.name.toUpperCase()}: ${info.title}`, info.prompt);
      renderLegend();
    } else if (nextPhase === 'playing') {
      el.discoMainLabel.textContent = String(Math.ceil(state.timerRemaining));
      el.discoSubLabel.textContent = state.paused ? 'Pausado' : '¡A escribir!';
      el.btnPauseResume.textContent = state.paused ? '▶ Seguir' : '⏸ Pausar';
    } else if (nextPhase === 'time_up') {
      setRingProgress(0);
      el.discoMainLabel.textContent = '¡FIN!';
      el.discoSubLabel.textContent = 'Toca para revelar';
    } else if (nextPhase === 'revealed') {
      showRevealModal();
    }
  }

  function setRingProgress(ratio) {
    const clamped = Math.max(0, Math.min(1, ratio));
    el.timerRingProgress.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - clamped));
  }

  // ---------- Selección y Precarga de Canción ----------
  async function pickAndPrepareSong(avoidId = null) {
    state.resolvingSong = true;
    state.currentSong = null;
    state.currentResolved = null;

    let { all, unplayed } = getActiveDeck();
    if (all.length === 0) {
      showToast('Activa al menos un mazo en Ajustes ⚙️');
      state.resolvingSong = false;
      return false;
    }

    if (unplayed.length === 0) {
      state.playedIds = [];
      saveState();
      showToast('¡Has recorrido todo el mazo! Barajando de nuevo 🔄');
      unplayed = [...all];
    }

    // Barajar candidatos para probar hasta encontrar uno con audio disponible
    const candidates = unplayed
      .filter((s) => s.id !== avoidId || unplayed.length === 1)
      .sort(() => Math.random() - 0.5);

    const maxAttempts = Math.min(6, candidates.length);
    for (let i = 0; i < maxAttempts; i++) {
      const candidate = candidates[i];
      const resolved = await window.TribingoAudio.resolveSong(candidate);
      if (resolved && resolved.url) {
        state.currentSong = candidate;
        state.currentResolved = resolved;
        state.resolvingSong = false;
        if (state.phase === 'category_ready') {
          el.discoMainLabel.textContent = '▶ PLAY';
          el.discoSubLabel.textContent = `Pulsa (${state.timerDuration}s)`;
        }
        return true;
      }
    }

    // Fallback si estamos sin internet y sin MP3 locales: igualmente seleccionamos una canción
    // para que no se bloquee la UI y avisamos al usuario
    state.currentSong = candidates[0];
    state.currentResolved = null;
    state.resolvingSong = false;
    if (state.phase === 'category_ready') {
      el.discoMainLabel.textContent = '⚠️ SIN AUDIO';
      el.discoSubLabel.textContent = 'Revisa conexión / MP3';
    }
    showToast('No se encontró audio online. Comprueba conexión o carga tus MP3.', 3800);
    return false;
  }

  // ---------- Giro de la Bola de Discoteca ----------
  function spinWheel(extraVelocity = 0) {
    if (state.phase === 'spinning' || state.phase === 'playing') return;

    window.TribingoSFX.unlock();
    window.TribingoAudio.unlock();
    requestWakeLock();
    window.TribingoAudio.stopImmediate();

    setPhase('spinning');

    // Elegir categoría aleatoria de las 5
    const targetIdx = Math.floor(Math.random() * CATEGORIES.length);
    const sliceAngle = 360 / CATEGORIES.length; // 72°

    // Para que el gajo targetIdx quede arriba (bajo el puntero), el ángulo mod 360 debe ser (360 - targetIdx * 72) % 360
    const jitter = (Math.random() - 0.5) * 44; // variación natural dentro del gajo (±22°)
    const targetMod = (360 - targetIdx * sliceAngle + jitter + 360) % 360;
    const currentMod = ((state.wheelAngle % 360) + 360) % 360;
    const deltaToTarget = (targetMod - currentMod + 360) % 360;
    const fullSpins = 4 + Math.floor(Math.random() * 2) + (extraVelocity > 400 ? 1 : 0);

    const startAngle = state.wheelAngle;
    const totalDelta = fullSpins * 360 + deltaToTarget;
    const duration = 2300;
    const startTime = performance.now();

    // Precargar la canción en paralelo mientras gira la ruleta
    const songPromise = pickAndPrepareSong(state.currentSong ? state.currentSong.id : null);

    let lastSliceCrossing = Math.floor((startAngle + sliceAngle / 2) / sliceAngle);

    cancelAnimationFrame(spinAnimId);
    function step(now) {
      const t = Math.min(1, (now - startTime) / duration);
      // Ease out quintic suave y realista
      const eased = 1 - Math.pow(1 - t, 4.2);
      const current = startAngle + totalDelta * eased;
      state.wheelAngle = current;
      el.wheelSvg.style.transform = `rotate(${current}deg)`;

      const currentSliceCrossing = Math.floor((current + sliceAngle / 2) / sliceAngle);
      if (currentSliceCrossing !== lastSliceCrossing) {
        lastSliceCrossing = currentSliceCrossing;
        window.TribingoSFX.playTick(0.92 + (1 - t) * 0.28);
        el.wheelPointer.classList.add('tick-bounce');
        setTimeout(() => el.wheelPointer.classList.remove('tick-bounce'), 70);
      }

      if (t < 1) {
        spinAnimId = requestAnimationFrame(step);
      } else {
        state.currentCategory = CATEGORIES[targetIdx];
        window.TribingoSFX.playLand();
        setPhase('category_ready');
        songPromise.catch(() => {});
      }
    }

    spinAnimId = requestAnimationFrame(step);
  }

  // ---------- Reproducción + Temporizador de 25s ----------
  async function startRoundPlayback() {
    if (state.phase !== 'category_ready') return;
    window.TribingoSFX.unlock();
    window.TribingoAudio.unlock();

    if (state.resolvingSong) {
      showToast('Un segundo, cargando la canción…', 1500);
      return;
    }

    if (!state.currentResolved) {
      const ok = await pickAndPrepareSong();
      if (!ok || !state.currentResolved) return;
    }

    state.timerRemaining = state.timerDuration;
    state.paused = false;
    lastWholeSecond = state.timerDuration;
    setPhase('playing');

    try {
      await window.TribingoAudio.playResolved(state.currentResolved, {
        onError: () => {
          showToast('Error al reproducir esta canción. Cambiando a otra…');
          stopTimer();
          setPhase('category_ready');
          pickAndPrepareSong(state.currentSong && state.currentSong.id);
        }
      });
    } catch (err) {
      showToast('Toca de nuevo ▶ PLAY para iniciar el audio en el iPad');
      setPhase('category_ready');
      return;
    }

    // Marcar canción como jugada para que no se repita
    if (state.currentSong && !state.playedIds.includes(state.currentSong.id)) {
      state.playedIds.push(state.currentSong.id);
      saveState();
      updateDeckStats();
    }

    startTimerLoop();
  }

  function startTimerLoop() {
    stopTimer();
    timerLastTick = performance.now();

    function tick(now) {
      if (state.phase !== 'playing' || state.paused) return;
      const dt = (now - timerLastTick) / 1000;
      timerLastTick = now;

      state.timerRemaining = Math.max(0, state.timerRemaining - dt);
      const ratio = state.timerRemaining / state.timerDuration;
      setRingProgress(ratio);

      const ceilSec = Math.ceil(state.timerRemaining);
      el.discoMainLabel.textContent = String(ceilSec);

      if (ceilSec <= 5 && ceilSec > 0) {
        el.body.classList.add('urgent-timer');
      }

      if (ceilSec < lastWholeSecond && ceilSec > 0) {
        lastWholeSecond = ceilSec;
        if (ceilSec <= 5) {
          window.TribingoSFX.playCountdownTick(true);
        } else if (ceilSec <= 10) {
          window.TribingoSFX.playCountdownTick(false);
        }
      }

      if (state.timerRemaining <= 0) {
        onTimeUp();
        return;
      }

      timerRaf = requestAnimationFrame(tick);
    }

    timerRaf = requestAnimationFrame(tick);
  }

  function stopTimer() {
    if (timerRaf) {
      cancelAnimationFrame(timerRaf);
      timerRaf = null;
    }
  }

  function onTimeUp() {
    stopTimer();
    window.TribingoAudio.fadeOutAndStop(650);
    window.TribingoSFX.playBuzzer();
    setPhase('time_up');
  }

  function togglePause() {
    if (state.phase !== 'playing') return;
    if (!state.paused) {
      state.paused = true;
      stopTimer();
      window.TribingoAudio.stopImmediate();
      el.discoSubLabel.textContent = 'Pausado';
      el.btnPauseResume.textContent = '▶ Seguir';
    } else {
      state.paused = false;
      el.discoSubLabel.textContent = '¡A escribir!';
      el.btnPauseResume.textContent = '⏸ Pausar';
      if (state.currentResolved) {
        window.TribingoAudio.playResolved(state.currentResolved).catch(() => {});
      }
      startTimerLoop();
    }
  }

  // ---------- Revelado de Respuesta ----------
  function showRevealModal() {
    stopTimer();
    window.TribingoAudio.fadeOutAndStop(450);
    window.TribingoSFX.playReveal();

    const song = state.currentSong;
    const cat = state.currentCategory;
    if (!song || !cat) return;

    const info = getCategoryInfo(cat);
    const ans = computeAnswer(song, cat);

    el.revealCatBar.style.background = cat.hex;
    el.revealCatBar.style.color = ['yellow', 'green', 'blue'].includes(cat.id) ? '#090714' : '#ffffff';
    el.revealCatIcon.textContent = cat.icon;
    el.revealCatLabel.textContent = `${cat.name.toUpperCase()} · ${info.title.toUpperCase()}`;

    el.revealAnswerBig.textContent = ans.big;
    el.revealAnswerDetail.textContent = ans.detail;

    el.revealSongTitle.textContent = song.title;
    el.revealSongArtist.textContent = song.artist;
    el.revealSongYear.textContent = String(song.year);
    el.revealSongType.textContent = song.type === 'group' ? 'Grupo / Dúo' : 'Solista';
    const packObj = PACKS.find((p) => p.id === song.pack);
    if (el.revealSongPack) {
      el.revealSongPack.textContent = packObj ? packObj.label : '';
      el.revealSongPack.classList.toggle('hidden', !packObj);
    }
    el.revealSongSource.textContent = state.currentResolved ? state.currentResolved.source : 'Sin audio';

    if (state.currentResolved && state.currentResolved.artwork) {
      el.revealCover.src = state.currentResolved.artwork;
      el.revealCover.classList.remove('hidden');
      el.revealCoverFallback.classList.add('hidden');
    } else {
      el.revealCover.classList.add('hidden');
      el.revealCoverFallback.classList.remove('hidden');
    }

    el.revealMarkHint.innerHTML = `Si has acertado, marca una casilla <strong style="color:${cat.hex}">${cat.name.toUpperCase()}</strong> en tu cartón.`;
    setMirrorContent(`✅ ${ans.big}`, `${song.title} — ${song.artist} (${song.year})`);
    el.revealOverlay.classList.remove('hidden');
  }

  function nextRound() {
    window.TribingoAudio.stopImmediate();
    state.roundNumber++;
    saveState();
    updateDeckStats();
    el.revealOverlay.classList.add('hidden');
    setPhase('idle');
  }

  // ---------- Confetti ¡BINGO! ----------
  function launchConfetti() {
    const canvas = el.confettiCanvas;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = CATEGORIES.map((c) => c.hex).concat(['#ffffff']);
    const pieces = Array.from({ length: 140 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.6,
      w: 8 + Math.random() * 8,
      h: 5 + Math.random() * 6,
      vx: (Math.random() - 0.5) * 5,
      vy: 3 + Math.random() * 5.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));

    let frames = 0;
    function draw() {
      frames++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of pieces) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.06;
        p.rot += p.vrot;
        if (p.y < canvas.height + 30) alive = true;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (alive && frames < 240) {
        requestAnimationFrame(draw);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(draw);
  }

  // ---------- Ajustes, Mazos e Importador Híbrido ----------
  function renderSettingsUI() {
    // Packs
    const allSongs = getAllSongs();
    el.packsList.innerHTML = PACKS.map((pack) => {
      const count = allSongs.filter((s) => s.pack === pack.id).length;
      if (pack.id === 'custom' && count === 0) return '';
      const checked = state.activePacks.includes(pack.id) ? 'checked' : '';
      return `
        <label class="pack-row">
          <span>${pack.label}<span class="pack-count">(${count})</span></span>
          <input type="checkbox" data-pack="${pack.id}" ${checked} />
        </label>
      `;
    }).join('');

    el.packsList.querySelectorAll('input[data-pack]').forEach((input) => {
      input.addEventListener('change', () => {
        const id = input.getAttribute('data-pack');
        if (input.checked) {
          if (!state.activePacks.includes(id)) state.activePacks.push(id);
        } else {
          if (state.activePacks.length === 1) {
            input.checked = true;
            showToast('Debe haber al menos un mazo activo');
            return;
          }
          state.activePacks = state.activePacks.filter((p) => p !== id);
        }
        saveState();
        updateDeckStats();
      });
    });

    // Timer
    el.timerSegmented.querySelectorAll('button').forEach((btn) => {
      const sec = Number(btn.getAttribute('data-sec'));
      btn.classList.toggle('active', sec === state.timerDuration);
    });

    el.chkSfx.checked = state.sfxEnabled;
    el.chkMirror.checked = state.mirrorMode;
    el.inputCloudBase.value = state.cloudBaseUrl;

    if (state.customSongs.length > 0) {
      el.customSongsStatus.textContent = `✓ ${state.customSongs.length} canciones personalizadas cargadas`;
      el.btnClearCustom.classList.remove('hidden');
    } else {
      el.customSongsStatus.textContent = '';
      el.btnClearCustom.classList.add('hidden');
    }
  }

  function parseCsvLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function importPlaylistText(text, filename) {
    let imported = [];
    if (filename.toLowerCase().endsWith('.json')) {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.songs || [];
      imported = list
        .filter((s) => s.title && s.artist && s.year)
        .map((s, idx) => ({
          id: s.id || `imp-${Date.now()}-${idx}`,
          title: String(s.title).trim(),
          artist: String(s.artist).trim(),
          year: parseInt(s.year, 10) || 2000,
          type: s.type === 'group' ? 'group' : 'solo',
          audioUrl: s.audioUrl || undefined,
          startAt: Number(s.startAt) || 0,
          pack: 'custom'
        }));
    } else {
      // CSV (formato Exportify de Spotify o CSV sencillo title,artist,year)
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) throw new Error('CSV vacío');
      const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
      const titleIdx = headers.findIndex((h) => h.includes('track name') || h === 'title' || h === 'titulo' || h === 'título');
      const artistIdx = headers.findIndex((h) => h.includes('artist name') || h === 'artist' || h === 'artista');
      const dateIdx = headers.findIndex((h) => h.includes('release date') || h === 'year' || h === 'año' || h === 'ano');
      const urlIdx = headers.findIndex((h) => h.includes('audiourl') || h.includes('mp3'));

      if (titleIdx === -1 || artistIdx === -1) {
        throw new Error('Columnas no reconocidas. Usa Exportify o columnas title,artist,year.');
      }

      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvLine(lines[i]);
        const title = cols[titleIdx];
        const artistRaw = cols[artistIdx];
        if (!title || !artistRaw) continue;
        const artist = artistRaw.replace(/;/g, ' & ');
        const dateStr = dateIdx >= 0 ? cols[dateIdx] || '' : '';
        const yearMatch = dateStr.match(/\d{4}/);
        const year = yearMatch ? parseInt(yearMatch[0], 10) : 2000;
        const isGroup = artist.includes('&') || artist.includes(',');

        imported.push({
          id: `csv-${Date.now()}-${i}`,
          title,
          artist,
          year,
          type: isGroup ? 'group' : 'solo',
          audioUrl: urlIdx >= 0 && cols[urlIdx] ? cols[urlIdx] : undefined,
          pack: 'custom'
        });
      }
    }

    if (imported.length === 0) {
      throw new Error('No se encontraron canciones válidas en el archivo.');
    }

    state.customSongs = [...state.customSongs, ...imported];
    if (!state.activePacks.includes('custom')) state.activePacks.push('custom');
    saveState();
    renderSettingsUI();
    updateDeckStats();
    showToast(`¡${imported.length} canciones importadas! 🎉`, 3500);
  }

  function openDrawer() {
    renderSettingsUI();
    el.drawerBackdrop.classList.remove('hidden');
    el.settingsDrawer.classList.add('open');
  }

  function closeDrawer() {
    el.drawerBackdrop.classList.add('hidden');
    el.settingsDrawer.classList.remove('open');
  }

  // ---------- Modal QR para Cartón en el Móvil ----------
  function getMobileCardUrl() {
    const baseUrl =
      window.location.protocol === 'file:'
        ? 'https://mariagilixd.github.io/tribingo/carton-movil.html'
        : new URL('./carton-movil.html', window.location.href).href;
    const url = new URL(baseUrl);
    url.searchParams.set('side', state.side);
    if (el.chkQrFreeCenter && el.chkQrFreeCenter.checked) {
      url.searchParams.set('free', '1');
    }
    return url.toString();
  }

  function renderQrCode() {
    const url = getMobileCardUrl();
    if (el.qrUrlText) el.qrUrlText.textContent = url;
    if (el.btnOpenMobileCard) el.btnOpenMobileCard.href = url;
    if (!el.qrCodeBox) return;
    if (typeof window.qrcode !== 'function') {
      el.qrCodeBox.textContent = 'No se pudo cargar el generador QR.';
      return;
    }
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    el.qrCodeBox.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
  }

  function openQrModal() {
    renderQrCode();
    if (el.qrOverlay) el.qrOverlay.classList.remove('hidden');
  }

  function closeQrModal() {
    if (el.qrOverlay) el.qrOverlay.classList.add('hidden');
  }

  // ---------- Gesto táctil de girar la ruleta con el dedo ----------
  function setupWheelGesture() {
    let startX = 0;
    let startY = 0;
    let startT = 0;

    el.wheelSvg.addEventListener(
      'pointerdown',
      (e) => {
        if (state.phase !== 'idle' && state.phase !== 'category_ready') return;
        startX = e.clientX;
        startY = e.clientY;
        startT = performance.now();
      },
      { passive: true }
    );

    el.wheelSvg.addEventListener(
      'pointerup',
      (e) => {
        if (!startT) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const dist = Math.hypot(dx, dy);
        const dt = Math.max(16, performance.now() - startT);
        startT = 0;
        if (dist > 28 && (state.phase === 'idle' || state.phase === 'category_ready')) {
          spinWheel((dist / dt) * 1000);
        }
      },
      { passive: true }
    );
  }

  // ---------- Event Listeners ----------
  function bindEvents() {
    function syncSideButtons() {
      el.btnSideA.classList.toggle('active', state.side === 'A');
      el.btnSideB.classList.toggle('active', state.side === 'B');
      if (el.btnSideK) el.btnSideK.classList.toggle('active', state.side === 'K');
      if (el.btnSideJ) el.btnSideJ.classList.toggle('active', state.side === 'J');
    }

    function switchSide(nextSide, { autoSwitchPacks = true, silent = false } = {}) {
      const prevSide = state.side;
      if (nextSide === prevSide) return;

      if (autoSwitchPacks) {
        if ((prevSide === 'A' || prevSide === 'B') && (nextSide === 'K' || nextSide === 'J')) {
          state.savedClassicPacks = [...state.activePacks];
        }
        if (nextSide === 'K') {
          state.activePacks = ['ninos'];
        } else if (nextSide === 'J') {
          state.activePacks = ['jovenes'];
        } else if ((nextSide === 'A' || nextSide === 'B') && (prevSide === 'K' || prevSide === 'J')) {
          state.activePacks =
            Array.isArray(state.savedClassicPacks) && state.savedClassicPacks.length
              ? [...state.savedClassicPacks]
              : PACKS.filter((p) => p.defaultOn).map((p) => p.id);
        }
      }

      state.side = nextSide;
      syncSideButtons();
      saveState();
      renderWheel();
      renderLegend();
      updateDeckStats();
      if (el.settingsDrawer.classList.contains('open')) renderSettingsUI();
      if (state.phase === 'category_ready' && state.currentCategory) {
        setPhase('category_ready');
      }

      if (!silent) {
        const msgs = {
          A: 'Cara A: Modo Principiantes activado',
          B: 'Cara B: Modo Expertos activado 🔥',
          K: '🧸 Modo Niños activado (mazo Disney y Peques)',
          J: '⚡ Modo Jóvenes activado (mazo Virales y Urbano Actual)'
        };
        showToast(msgs[nextSide] || 'Modo actualizado');
      }
    }

    // Selector de modo: Cara A / Cara B / Niños / Jóvenes
    [el.btnSideA, el.btnSideB, el.btnSideK, el.btnSideJ].filter(Boolean).forEach((btn) => {
      btn.addEventListener('click', () => {
        switchSide(btn.getAttribute('data-side'));
      });
    });

    // Bola central: acción inteligente según fase
    el.discoBallBtn.addEventListener('click', () => {
      if (state.phase === 'idle') spinWheel();
      else if (state.phase === 'category_ready') startRoundPlayback();
      else if (state.phase === 'playing') togglePause();
      else if (state.phase === 'time_up') setPhase('revealed');
    });

    el.btnSpinAction.addEventListener('click', () => spinWheel());
    el.btnPlayAction.addEventListener('click', () => startRoundPlayback());
    el.btnRespin.addEventListener('click', () => spinWheel());

    el.btnSkipSong.addEventListener('click', async () => {
      if (state.phase !== 'category_ready') return;
      el.discoMainLabel.textContent = '⏳';
      el.discoSubLabel.textContent = 'Cambiando…';
      await pickAndPrepareSong(state.currentSong && state.currentSong.id);
      showToast('Nueva canción secreta preparada 🔀');
    });

    el.btnRevealEarly.addEventListener('click', () => setPhase('revealed'));
    el.btnPauseResume.addEventListener('click', () => togglePause());
    el.btnRevealNow.addEventListener('click', () => setPhase('revealed'));

    el.btnReplayClip.addEventListener('click', () => {
      if (!state.currentResolved) return;
      window.TribingoAudio.playResolved(state.currentResolved).catch(() => {});
      showToast('Escuchando de nuevo… 🔊', 2000);
    });

    el.btnListenAgainReveal.addEventListener('click', () => {
      if (!state.currentResolved) return;
      if (window.TribingoAudio.isPlaying()) {
        window.TribingoAudio.stopImmediate();
        el.btnListenAgainReveal.textContent = '🔊 Volver a oír';
      } else {
        window.TribingoAudio.playResolved(state.currentResolved, {
          onEnded: () => (el.btnListenAgainReveal.textContent = '🔊 Volver a oír')
        }).catch(() => {});
        el.btnListenAgainReveal.textContent = '⏹ Parar audio';
      }
    });

    el.btnNextRound.addEventListener('click', () => {
      el.btnListenAgainReveal.textContent = '🔊 Volver a oír';
      nextRound();
    });

    // Modo 360° espejo
    const applyMirror = () => {
      el.body.classList.toggle('mirror-mode', state.mirrorMode);
      el.btnMirror.classList.toggle('active-toggle', state.mirrorMode);
      el.chkMirror.checked = state.mirrorMode;
    };

    el.btnMirror.addEventListener('click', () => {
      state.mirrorMode = !state.mirrorMode;
      applyMirror();
      saveState();
      showToast(state.mirrorMode ? 'Vista 360° activada para el otro lado de la mesa 🔄' : 'Vista 360° desactivada');
    });

    el.chkMirror.addEventListener('change', () => {
      state.mirrorMode = el.chkMirror.checked;
      applyMirror();
      saveState();
    });

    // ¡BINGO!
    el.btnBingo.addEventListener('click', () => {
      window.TribingoSFX.unlock();
      window.TribingoAudio.stopImmediate();
      stopTimer();
      window.TribingoSFX.playBingoFanfare();
      launchConfetti();
      el.bingoOverlay.classList.remove('hidden');
    });

    el.btnCloseBingo.addEventListener('click', () => {
      el.bingoOverlay.classList.add('hidden');
    });

    el.btnNewGameAfterBingo.addEventListener('click', () => {
      el.bingoOverlay.classList.add('hidden');
      state.roundNumber = 1;
      saveState();
      updateDeckStats();
      setPhase('idle');
      showToast('¡Nueva partida lista! 🪩');
    });

    // QR Móvil
    if (el.btnQrMobile) el.btnQrMobile.addEventListener('click', openQrModal);
    if (el.btnCloseQr) el.btnCloseQr.addEventListener('click', closeQrModal);
    if (el.chkQrFreeCenter) el.chkQrFreeCenter.addEventListener('change', renderQrCode);
    if (el.qrOverlay) {
      el.qrOverlay.addEventListener('click', (e) => {
        if (e.target === el.qrOverlay) closeQrModal();
      });
    }
    if (el.btnCopyQrUrl) {
      el.btnCopyQrUrl.addEventListener('click', async () => {
        const url = getMobileCardUrl();
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(url);
          } else {
            const ta = document.createElement('textarea');
            ta.value = url;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
          }
          showToast('Enlace copiado 📋');
        } catch (_) {
          showToast('Copia manualmente el enlace de arriba');
        }
      });
    }

    // Ajustes drawer
    el.btnSettings.addEventListener('click', openDrawer);
    el.btnCloseDrawer.addEventListener('click', closeDrawer);
    el.drawerBackdrop.addEventListener('click', closeDrawer);

    if (el.packPresets) {
      const PACK_PRESETS = {
        all: PACKS.filter((p) => p.defaultOn).map((p) => p.id),
        ninos: ['ninos'],
        jovenes: ['jovenes'],
        es: ['fiesta_es', 'verbena_rumba', 'latino', 'indie_es'],
        intl: ['internacional', 'rock', 'electronica', 'hiphop_rnb', 'cine_disney', 'clasicos_oro']
      };
      el.packPresets.querySelectorAll('button[data-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.getAttribute('data-preset');
          const next = PACK_PRESETS[key];
          if (!next || !next.length) return;
          state.activePacks = [...next];
          if (key === 'ninos' && state.side !== 'K') {
            state.side = 'K';
          } else if (key === 'jovenes' && state.side !== 'J') {
            state.side = 'J';
          } else if (key === 'all' && (state.side === 'K' || state.side === 'J')) {
            state.side = 'A';
          }
          el.btnSideA.classList.toggle('active', state.side === 'A');
          el.btnSideB.classList.toggle('active', state.side === 'B');
          if (el.btnSideK) el.btnSideK.classList.toggle('active', state.side === 'K');
          if (el.btnSideJ) el.btnSideJ.classList.toggle('active', state.side === 'J');
          saveState();
          renderWheel();
          renderLegend();
          renderSettingsUI();
          updateDeckStats();
          if (state.phase === 'category_ready' && state.currentCategory) {
            setPhase('category_ready');
          }
          showToast(
            key === 'all'
              ? 'Mazo Clásico activado 🎵'
              : key === 'ninos'
              ? '🧸 Modo Niños activado (Disney y Peques)'
              : key === 'jovenes'
              ? '⚡ Modo Jóvenes activado (Virales y Urbano)'
              : key === 'es'
              ? 'Modo Fiesta Española activado 🇪🇸'
              : 'Modo Internacional activado 🌍'
          );
        });
      });
    }

    el.timerSegmented.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.timerDuration = Number(btn.getAttribute('data-sec'));
        saveState();
        renderSettingsUI();
        updateDeckStats();
        if (state.phase === 'category_ready') setPhase('category_ready');
      });
    });

    el.chkSfx.addEventListener('change', () => {
      state.sfxEnabled = el.chkSfx.checked;
      window.TribingoSFX.setEnabled(state.sfxEnabled);
      saveState();
    });

    // Carga de MP3 locales
    el.inputLocalMp3.addEventListener('change', () => {
      const files = el.inputLocalMp3.files;
      if (!files || !files.length) return;
      const { added, parsedSongs } = window.TribingoAudio.registerLocalFiles(files);
      if (parsedSongs.length > 0) {
        state.customSongs = [...state.customSongs, ...parsedSongs];
        if (!state.activePacks.includes('custom')) state.activePacks.push('custom');
      }
      renderSettingsUI();
      updateDeckStats();
      showToast(`Cargados ${added} archivos MP3 locales (${parsedSongs.length} añadidos al mazo)`, 3600);
      el.inputLocalMp3.value = '';
    });

    // Importador CSV / JSON
    el.inputImportPlaylist.addEventListener('change', async () => {
      const file = el.inputImportPlaylist.files && el.inputImportPlaylist.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        importPlaylistText(text, file.name);
      } catch (err) {
        showToast(`Error al importar: ${err.message}`, 4000);
      }
      el.inputImportPlaylist.value = '';
    });

    // URL base nube
    el.btnSaveCloudBase.addEventListener('click', () => {
      state.cloudBaseUrl = el.inputCloudBase.value.trim();
      window.TribingoAudio.setCloudBaseUrl(state.cloudBaseUrl);
      saveState();
      showToast('URL base de nube guardada ☁️');
    });

    // Reset mazo / borrar importadas
    el.btnResetPlayed.addEventListener('click', () => {
      state.playedIds = [];
      state.roundNumber = 1;
      saveState();
      updateDeckStats();
      showToast('Todas las canciones barajadas de nuevo 🔄');
    });

    el.btnClearCustom.addEventListener('click', () => {
      state.customSongs = [];
      saveState();
      renderSettingsUI();
      updateDeckStats();
      showToast('Canciones importadas eliminadas');
    });

    // Re-activar WakeLock al volver a la app en iPad
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') requestWakeLock();
    });

    setupWheelGesture();
  }

  // ---------- Inicialización ----------
  function init() {
    loadState();
    window.TribingoSFX.setEnabled(state.sfxEnabled);
    window.TribingoAudio.setCloudBaseUrl(state.cloudBaseUrl);

    el.btnSideA.classList.toggle('active', state.side === 'A');
    el.btnSideB.classList.toggle('active', state.side === 'B');
    if (el.btnSideK) el.btnSideK.classList.toggle('active', state.side === 'K');
    if (el.btnSideJ) el.btnSideJ.classList.toggle('active', state.side === 'J');
    el.body.classList.toggle('mirror-mode', state.mirrorMode);
    el.btnMirror.classList.toggle('active-toggle', state.mirrorMode);

    renderWheel();
    renderLegend();
    updateDeckStats();
    setPhase('idle');
    bindEvents();

    // Registrar Service Worker para PWA instalable en iPad
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker
        .register('./sw.js')
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    }
  }

  init();
})();
