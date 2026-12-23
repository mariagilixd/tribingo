// ============================================================
// TRIBINGO — Motor de Audio Híbrido (MP3 Cloud/Local + iTunes/Deezer Previews)
// Diseñado para funcionar sin CORS ni bloqueos de autoplay en Safari iPad.
// ============================================================

window.TribingoAudio = (() => {
  const player = new Audio();
  player.preload = 'auto';
  player.playsInline = true;

  // Caché en memoria: songId -> { url, artwork, source, startAt }
  const resolvedCache = new Map();
  // Archivos MP3 locales cargados en esta sesión: normalizedName -> objectUrl
  const localFileMap = new Map();
  let cloudBaseUrl = '';
  let fadeInterval = null;
  let unlocked = false;

  // Silencio mínimo en WAV base64 para desbloquear <audio> en iOS Safari dentro de un toque
  const SILENT_WAV =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  function unlock() {
    if (unlocked) return;
    try {
      player.src = SILENT_WAV;
      player.volume = 0.01;
      const p = player.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          player.pause();
          player.currentTime = 0;
          player.volume = 1;
          unlocked = true;
        }).catch(() => {});
      }
    } catch (_) {}
  }

  function setCloudBaseUrl(url) {
    cloudBaseUrl = (url || '').trim().replace(/\/+$/, '');
  }

  function normalizeKey(str) {
    return (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function registerLocalFiles(fileList) {
    let added = 0;
    const newSongs = [];
    for (const file of fileList) {
      if (!file.type.startsWith('audio/') && !/\.(mp3|m4a|wav|ogg|aac)$/i.test(file.name)) {
        continue;
      }
      const objectUrl = URL.createObjectURL(file);
      const baseName = file.name.replace(/\.[^.]+$/, '');
      const key = normalizeKey(baseName);
      localFileMap.set(key, objectUrl);
      added++;

      // Si el archivo tiene formato "Artista - Título (Año).mp3" lo detectamos automáticamente
      const match = baseName.match(/^(.+?)\s*-\s*(.+?)(?:\s*\((\d{4})\))?$/);
      if (match) {
        newSongs.push({
          id: 'local-' + key.slice(0, 24) + '-' + Date.now().toString(36) + added,
          artist: match[1].trim(),
          title: match[2].trim(),
          year: match[3] ? parseInt(match[3], 10) : 2000,
          type: 'solo',
          pack: 'custom',
          audioUrl: objectUrl,
          startAt: 0
        });
      }
    }
    // Limpiar caché para que priorice los MP3 locales recién cargados
    resolvedCache.clear();
    return { added, parsedSongs: newSongs };
  }

  function findMatchingLocalFile(song) {
    if (localFileMap.size === 0) return null;
    const titleKey = normalizeKey(song.title);
    const artistKey = normalizeKey(song.artist);
    const combined = `${artistKey} ${titleKey}`;

    if (localFileMap.has(combined)) return localFileMap.get(combined);
    if (localFileMap.has(titleKey)) return localFileMap.get(titleKey);

    for (const [fileKey, url] of localFileMap.entries()) {
      if (fileKey.includes(titleKey) && titleKey.length >= 4) {
        return url;
      }
    }
    return null;
  }

  function stripDecorators(str) {
    return (str || '')
      .replace(/\s*\([^)]*\)/g, ' ')
      .replace(/\s*\[[^\]]*\]/g, ' ')
      .replace(/\s+-\s+(single|remaster(ed)?.*|radio edit|edit|feat\.?.*|from .*|version.*)$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function containsWholePhrase(haystack, needle) {
    if (!haystack || !needle || needle.length < 4) return false;
    return ` ${haystack} `.includes(` ${needle} `);
  }

  // Helper JSONP genérico con timeout y limpieza segura
  function jsonpRequest(buildUrl, cbPrefix) {
    return new Promise((resolve) => {
      const cbName = cbPrefix + Math.random().toString(36).slice(2, 10);
      const script = document.createElement('script');
      let finished = false;

      const cleanup = () => {
        if (script.parentNode) script.parentNode.removeChild(script);
        try {
          delete window[cbName];
        } catch (_) {
          window[cbName] = undefined;
        }
      };

      const timer = setTimeout(() => {
        if (!finished) {
          finished = true;
          cleanup();
          resolve(null);
        }
      }, 6500);

      window[cbName] = (data) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        cleanup();
        resolve(data);
      };

      script.src = buildUrl(cbName);
      script.onerror = () => {
        if (!finished) {
          finished = true;
          clearTimeout(timer);
          cleanup();
          resolve(null);
        }
      };
      document.head.appendChild(script);
    });
  }

  // Búsqueda JSONP en iTunes Search API (cero problemas de CORS incluso en file:// o iPad)
  async function jsonpItunesSearch(term, country = 'ES') {
    const encoded = encodeURIComponent(term);
    const data = await jsonpRequest(
      (cb) =>
        `https://itunes.apple.com/search?term=${encoded}&media=music&entity=song&limit=15&country=${country}&callback=${cb}`,
      '__tribingoItunesCb_'
    );
    const results = (data && data.results) || [];
    return results
      .filter((item) => Boolean(item.previewUrl))
      .map((item) => ({
        title: item.trackName || '',
        titleShort: item.trackName || '',
        artist: item.artistName || '',
        album: item.collectionName || '',
        previewUrl: item.previewUrl,
        artwork: item.artworkUrl100
          ? item.artworkUrl100.replace('100x100bb', '400x400bb')
          : null,
        source: 'Preview 30s',
        ttlMs: 0
      }));
  }

  // Búsqueda JSONP en Deezer API (fallback de alta cobertura para temas ausentes o enterrados en iTunes)
  async function jsonpDeezerSearch(query) {
    const encoded = encodeURIComponent(query);
    const data = await jsonpRequest(
      (cb) =>
        `https://api.deezer.com/search?q=${encoded}&limit=10&output=jsonp&callback=${cb}`,
      '__tribingoDeezerCb_'
    );
    const results = (data && data.data) || [];
    return results
      .filter((item) => Boolean(item.preview))
      .map((item) => ({
        title: item.title || '',
        titleShort: item.title_short || item.title || '',
        artist: (item.artist && item.artist.name) || '',
        album: (item.album && item.album.title) || '',
        previewUrl: item.preview,
        artwork:
          (item.album && (item.album.cover_big || item.album.cover_medium)) || null,
        source: 'Preview 30s',
        // Los enlaces firmados de Deezer caducan, renovarlos cada 10 min
        ttlMs: 10 * 60 * 1000
      }));
  }

  const STRONG_BAD_WORDS = [
    'karaoke',
    'tribute',
    'cover',
    'instrumental',
    'lullaby',
    'ringtone',
    'piano',
    '8 bit',
    'male version',
    'female version',
    'version salsa',
    'version bachata',
    'mandarin version',
    'chinese version',
    'japanese version',
    'korean version',
    'rumba mix',
    'tabata',
    'en vivo',
    'acoustic',
    'lo fi',
    'sped up',
    'slowed'
  ];

  const MILD_BAD_WORDS = ['remix', 'live'];

  function pickBestCandidate(candidates, song) {
    if (!candidates || !candidates.length) return null;

    const targetTitle = normalizeKey(song.title);
    const coreTargetTitle = normalizeKey(stripDecorators(song.title));
    const targetWords = coreTargetTitle.split(' ').filter((w) => w.length >= 3);

    const fullTargetArtist = normalizeKey(song.artist);
    const primaryTargetArtist = normalizeKey(song.artist.split('&')[0].trim());
    const artistTokens = fullTargetArtist.split(' ').filter((w) => w.length >= 3);
    const noteTokens = normalizeKey(song.note || '')
      .split(' ')
      .filter((w) => w.length >= 3);

    const isLooseArtist =
      song.pack === 'cine_disney' || song.pack === 'ninos' || Boolean(song.searchQuery);
    const minScore = isLooseArtist ? 12 : 16;

    let best = null;
    let bestScore = -1;

    for (const item of candidates) {
      if (!item.previewUrl) continue;

      const candTitle = normalizeKey(item.title);
      const coreCandTitle = normalizeKey(stripDecorators(item.titleShort || item.title));
      const candArtist = normalizeKey(item.artist);
      const candAlbum = normalizeKey(item.album);

      // 1. Coincidencia OBLIGATORIA de título
      let titleScore = 0;
      if (
        (coreCandTitle && coreTargetTitle && coreCandTitle === coreTargetTitle) ||
        (candTitle && targetTitle && candTitle === targetTitle)
      ) {
        titleScore = 18;
      } else if (
        containsWholePhrase(candTitle, coreTargetTitle) ||
        containsWholePhrase(coreCandTitle, coreTargetTitle) ||
        containsWholePhrase(coreTargetTitle, coreCandTitle)
      ) {
        titleScore = 12;
      } else if (targetWords.length > 0) {
        const candWordSet = new Set(
          `${candTitle} ${coreCandTitle}`.split(' ').filter((w) => w.length >= 3)
        );
        let shared = 0;
        for (const w of targetWords) {
          if (candWordSet.has(w)) shared++;
        }
        const ratio = shared / targetWords.length;
        if (ratio >= 0.65 || (shared >= 2 && ratio >= 0.6)) {
          titleScore = 8;
        }
      }

      if (titleScore === 0) continue;

      // 2. Coincidencia de artista (y álbum para bandas sonoras / Disney)
      let artistScore = 0;
      if (
        (candArtist && fullTargetArtist && candArtist === fullTargetArtist) ||
        (candArtist && primaryTargetArtist && candArtist === primaryTargetArtist) ||
        containsWholePhrase(candArtist, primaryTargetArtist) ||
        containsWholePhrase(primaryTargetArtist, candArtist) ||
        containsWholePhrase(fullTargetArtist, candArtist)
      ) {
        artistScore = 12;
      } else {
        let tokenHits = 0;
        for (const tok of artistTokens) {
          if (containsWholePhrase(candArtist, tok) || candArtist.split(' ').includes(tok)) {
            tokenHits++;
          }
        }
        if (tokenHits > 0) {
          artistScore = Math.min(10, tokenHits * 4);
        }
      }

      if (isLooseArtist && artistScore < 8) {
        const albumMatchesArtist = artistTokens.some((tok) => candAlbum.includes(tok));
        const albumMatchesNote = noteTokens.some((tok) => candAlbum.includes(tok));
        if (albumMatchesArtist || albumMatchesNote) {
          artistScore = Math.max(artistScore, 8);
        }
      }

      // Rechazar covers de artistas desconocidos fuera de cine/Disney/searchQuery
      if (!isLooseArtist && artistScore === 0) continue;

      // 3. Penalizaciones por karaoke / covers / remixes no pedidos
      const haystackAll = `${candTitle} ${candArtist} ${candAlbum}`;
      const targetAll = `${targetTitle} ${fullTargetArtist}`;
      let penalty = 0;

      for (const bad of STRONG_BAD_WORDS) {
        if (haystackAll.includes(bad) && !targetAll.includes(bad)) {
          penalty -= 25;
          break;
        }
      }
      for (const bad of MILD_BAD_WORDS) {
        if (containsWholePhrase(candTitle, bad) && !containsWholePhrase(targetTitle, bad)) {
          penalty -= 10;
        }
      }

      const score = titleScore + artistScore + penalty + (candTitle === targetTitle ? 2 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    return best && bestScore >= minScore ? best : null;
  }

  async function resolveSong(song) {
    if (!song) return null;
    const cached = resolvedCache.get(song.id);
    if (cached && (!cached.expiresAt || cached.expiresAt > Date.now())) {
      return cached;
    }

    // 1. Prioridad: audioUrl directo (MP3 propio en nube o local)
    if (song.audioUrl) {
      const fullUrl =
        /^https?:\/\/|^blob:|^data:/i.test(song.audioUrl)
          ? song.audioUrl
          : cloudBaseUrl
          ? `${cloudBaseUrl}/${song.audioUrl.replace(/^\/+/, '')}`
          : song.audioUrl;

      const resolved = {
        url: fullUrl,
        artwork: song.artwork || null,
        source: song.audioUrl.startsWith('blob:') ? 'MP3 local' : 'MP3 propio',
        startAt: Number(song.startAt) || 0,
        expiresAt: 0
      };
      resolvedCache.set(song.id, resolved);
      return resolved;
    }

    // 2. Prioridad: archivo MP3 cargado localmente que coincida por nombre
    const localMatch = findMatchingLocalFile(song);
    if (localMatch) {
      const resolved = {
        url: localMatch,
        artwork: song.artwork || null,
        source: 'MP3 local',
        startAt: Number(song.startAt) || 0,
        expiresAt: 0
      };
      resolvedCache.set(song.id, resolved);
      return resolved;
    }

    // 3. Prioridad: Búsqueda estricta híbrida (iTunes ES -> Deezer exacto -> Deezer general -> iTunes US)
    const cleanArtist = song.artist.split('&')[0].trim();
    const coreTitle = stripDecorators(song.title);
    const generalQuery = song.searchQuery || `${song.title} ${cleanArtist}`;
    const deezerExactQuery = song.searchQuery
      ? song.searchQuery
      : `artist:"${cleanArtist}" track:"${coreTitle}"`;

    let best = pickBestCandidate(await jsonpItunesSearch(generalQuery, 'ES'), song);

    if (!best) {
      best = pickBestCandidate(await jsonpDeezerSearch(deezerExactQuery), song);
    }

    if (!best) {
      best = pickBestCandidate(await jsonpDeezerSearch(generalQuery), song);
    }

    if (!best) {
      best = pickBestCandidate(await jsonpItunesSearch(generalQuery, 'US'), song);
    }

    if (best && best.previewUrl) {
      const resolved = {
        url: best.previewUrl,
        artwork: best.artwork || null,
        source: best.source || 'Preview 30s',
        startAt: 0,
        expiresAt: best.ttlMs ? Date.now() + best.ttlMs : 0
      };
      resolvedCache.set(song.id, resolved);
      return resolved;
    }

    return null;
  }

  function clearFade() {
    if (fadeInterval) {
      clearInterval(fadeInterval);
      fadeInterval = null;
    }
  }

  function playResolved(resolved, { onEnded, onError } = {}) {
    if (!resolved || !resolved.url) {
      if (onError) onError(new Error('Sin audio disponible'));
      return Promise.reject(new Error('Sin audio disponible'));
    }

    clearFade();
    player.pause();
    player.src = resolved.url;
    player.volume = 1;
    player.onended = () => {
      if (onEnded) onEnded();
    };
    player.onerror = () => {
      if (onError) onError(new Error('Error al reproducir el audio'));
    };

    const startAt = Number(resolved.startAt) || 0;
    if (startAt > 0) {
      player.addEventListener(
        'loadedmetadata',
        () => {
          try {
            if (player.duration > startAt + 5) {
              player.currentTime = startAt;
            }
          } catch (_) {}
        },
        { once: true }
      );
    }

    return player.play();
  }

  function fadeOutAndStop(durationMs = 700) {
    clearFade();
    if (player.paused) return;
    const steps = 14;
    const stepMs = durationMs / steps;
    const startVol = player.volume || 1;
    let current = 0;

    fadeInterval = setInterval(() => {
      current++;
      const nextVol = Math.max(0, startVol * (1 - current / steps));
      player.volume = nextVol;
      if (current >= steps) {
        clearFade();
        player.pause();
        player.volume = 1;
      }
    }, stepMs);
  }

  function stopImmediate() {
    clearFade();
    player.pause();
    try {
      player.currentTime = 0;
    } catch (_) {}
    player.volume = 1;
  }

  function isPlaying() {
    return !player.paused;
  }

  function getCached(songId) {
    const cached = resolvedCache.get(songId);
    if (!cached) return null;
    if (cached.expiresAt && cached.expiresAt <= Date.now()) {
      resolvedCache.delete(songId);
      return null;
    }
    return cached;
  }

  return {
    unlock,
    setCloudBaseUrl,
    registerLocalFiles,
    resolveSong,
    playResolved,
    fadeOutAndStop,
    stopImmediate,
    isPlaying,
    getCached
  };
})();
