// ============================================================
// HITSTER BINGO — Motor de Audio Híbrido (MP3 Cloud/Local + iTunes Previews)
// Diseñado para funcionar sin CORS ni bloqueos de autoplay en Safari iPad.
// ============================================================

window.HitsterAudio = (() => {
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

  // Búsqueda JSONP en iTunes Search API (cero problemas de CORS incluso en file:// o iPad)
  function jsonpItunesSearch(term, country = 'ES') {
    return new Promise((resolve) => {
      const cbName = '__hitsterItunesCb_' + Math.random().toString(36).slice(2, 10);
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
          resolve([]);
        }
      }, 6500);

      window[cbName] = (data) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        cleanup();
        resolve((data && data.results) || []);
      };

      const encoded = encodeURIComponent(term);
      script.src = `https://itunes.apple.com/search?term=${encoded}&media=music&entity=song&limit=8&country=${country}&callback=${cbName}`;
      script.onerror = () => {
        if (!finished) {
          finished = true;
          clearTimeout(timer);
          cleanup();
          resolve([]);
        }
      };
      document.head.appendChild(script);
    });
  }

  function pickBestItunesResult(results, song) {
    if (!results || !results.length) return null;
    const targetTitle = normalizeKey(song.title);
    const targetArtist = normalizeKey(song.artist);
    const artistTokens = targetArtist.split(' ').filter((w) => w.length > 2);

    let best = null;
    let bestScore = -1;

    for (const item of results) {
      if (!item.previewUrl) continue;
      const track = normalizeKey(item.trackName);
      const artist = normalizeKey(item.artistName);
      let score = 0;

      if (track === targetTitle) score += 10;
      else if (track.includes(targetTitle) || targetTitle.includes(track)) score += 6;

      if (artist === targetArtist) score += 8;
      else if (artist.includes(targetArtist) || targetArtist.includes(artist)) score += 5;
      else {
        for (const tok of artistTokens) {
          if (artist.includes(tok)) score += 2;
        }
      }

      // Penalizar versiones karaoke / tributo / instrumental / cover
      const badWords = ['karaoke', 'tribute', 'cover', 'instrumental', 'lullaby', 'ringtone', 'piano version'];
      if (badWords.some((w) => track.includes(w) || artist.includes(w))) {
        score -= 12;
      }

      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    return best || results.find((r) => Boolean(r.previewUrl)) || null;
  }

  async function resolveSong(song) {
    if (!song) return null;
    if (resolvedCache.has(song.id)) return resolvedCache.get(song.id);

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
        startAt: Number(song.startAt) || 0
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
        startAt: Number(song.startAt) || 0
      };
      resolvedCache.set(song.id, resolved);
      return resolved;
    }

    // 3. Prioridad: Preview automático de 30s vía iTunes API (ES y fallback US)
    const cleanArtist = song.artist.split('&')[0].trim();
    const query = song.searchQuery || `${song.title} ${cleanArtist}`;
    let results = await jsonpItunesSearch(query, 'ES');
    let best = pickBestItunesResult(results, song);

    if (!best) {
      results = await jsonpItunesSearch(query, 'US');
      best = pickBestItunesResult(results, song);
    }

    if (best && best.previewUrl) {
      const artwork = best.artworkUrl100
        ? best.artworkUrl100.replace('100x100bb', '400x400bb')
        : null;
      const resolved = {
        url: best.previewUrl,
        artwork,
        source: 'Preview 30s',
        startAt: 0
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
    return resolvedCache.get(songId) || null;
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
