# 🪩 TRIBINGO — Bingo Musical de Mesa para iPad

Versión web instalable (PWA) de **TRIBINGO** pensada para poner el **iPad plano en el centro de la mesa** y jugar con amigos usando cartones 5×5 imprimibles o en el móvil por QR.

## 📁 Archivos del proyecto
- `index.html`, `styles.css`, `app.js` — App principal de mesa con ruleta de 5 categorías, bola de discoteca con temporizador de 25s, **4 modos** (**Cara A Principiantes**, **Cara B Expertos**, **🧸 Modo Niños** y **⚡ Modo Jóvenes**), **Modo 360° espejo** y celebración de **¡BINGO!**.
- `songs.js` — Mazo completo de **475 temazos** repartidos en **12 packs activables** (con filtros rápidos *Clásico / Niños / Jóvenes / Fiesta ES / Internacional*):
  - 🇪🇸 Pop y Clásicos Españoles (60)
  - 🎺 Verbena, Rumba y Guilty Pleasures (35)
  - 💃 Latino, Salsa y Reggaetón (40)
  - 🦊 Indie y Alternativo Español (30)
  - 🎸 Rock y Metal (40)
  - 🌍 Pop Internacional 80s–2020s (55)
  - 🎧 Electrónica, Dance y Remember (35)
  - 🔥 Hip-Hop, Rap y R&B (30)
  - 🎬 Cine, Series, Anime y Disney (35)
  - 📻 Clásicos de Oro 50s, 60s y 70s (30)
  - 🧸 Modo Niños: Disney y Peques (40) *(desactivado por defecto en Cara A/B, se activa automáticamente con el botón 🧸 Niños)*
  - ⚡ Modo Jóvenes: Virales y Urbano Actual (45)
- `audio.js` — **Motor de audio híbrido**: reproduce previews automáticos de 30s (vía iTunes Search API sin cuentas ni login) + soporte para tus propios MP3 locales, carpeta en la nube (ej. Cloudflare R2) e importador de playlists CSV de Spotify (Exportify) / JSON.
- `sfx.js` — Efectos de sonido sintetizados (ticks de ruleta, cuenta atrás, bocina, revelado y fanfarria de Bingo).
- `cartones.html` — Generador imprimible en A4 (**2 cartones A5 por hoja**) de cartones 5×5 únicos y matemáticamente equilibrados (todas las filas, columnas y diagonales tienen los 5 colores) + hoja final de reglas.
- `carton-movil.html` y `qrcode.min.js` — **Cartón digital 5×5 interactivo para el móvil** y generador QR local offline: los jugadores escanean el botón **📱 QR Móvil** del iPad, reciben un cartón único equilibrado, escriben/ocultan su respuesta secreta, van tachando casillas con vibración y detecta **¡BINGO!** automáticamente.
- `manifest.json`, `sw.js`, `assets/icon.svg` — Configuración PWA para pantalla completa en iPad.

---

## 📱 Cómo abrirlo en tu iPad ahora mismo (por Wi-Fi local)
1. En el Mac, ejecuta en esta carpeta:
   ```bash
   python3 -m http.server 8090 --bind 0.0.0.0
   ```
2. Mira la IP local de tu Mac en *Ajustes del Sistema → Wi-Fi → Detalles* (por ejemplo `192.168.1.35`).
3. En el **iPad** (en el mismo Wi-Fi), abre **Safari** y entra a:
   `http://TU-IP-DEL-MAC:8090`
4. Pulsa el botón **Compartir** (cuadrado con flecha arriba) → **«Añadir a pantalla de inicio»** para jugarlo a pantalla completa como una app nativa.

> 💡 **Para tenerlo siempre online sin depender del Mac:** sube esta carpeta tal cual a **GitHub Pages**, **Cloudflare Pages** o **Netlify Drop** (todos gratuitos con HTTPS, lo que además activa al 100% la PWA offline en iPad).

---

## 📱 Cartón en el móvil sin papel (QR)
1. En el iPad pulsa el botón **📱 QR Móvil** de la barra superior (puedes activar la casilla central ⭐ libre si queréis).
2. Cada jugador escanea el QR con la cámara de su móvil y abre `carton-movil.html` al instante.
3. Cada móvil genera un **cartón 5×5 único y equilibrado** que se guarda solo aunque se bloquee la pantalla, incluye bloque para escribir y **ocultar la respuesta secreta**, avisa cuando estás **a 1 de BINGO** y celebra con confeti al completar una línea.

---

## 🖨️ Cómo imprimir los cartones 5×5
1. Abre `cartones.html` (o pulsa el botón **🖨️ Cartones** dentro de la app).
2. Elige cuántos cartones quieres (6, 8, 10, 12 o 16), el estilo (**Claro ahorro de tinta** o **Disco Oscuro**) y si quieres casilla central ⭐ libre.
3. Pulsa **🖨️ Imprimir / Guardar PDF** (escala 100%, con «Gráficos de fondo» activado).
4. **Truco:** imprime en cartulina de 250–300g, corta por la línea de puntos y **plastifica** cada cartón para escribir las respuestas con rotuladores borrables de pizarra blanca.

---

## ☁️ Cómo añadir tus propias canciones (Modo Híbrido)
Desde el botón **⚙️ Ajustes** dentro de la app tienes 3 formas:
1. **Importar playlist de Spotify (sin descargar MP3):** exporta tu playlist a `.csv` con Exportify y cárgala en *Importar Playlist*. Se añadirán automáticamente y sonarán con los previews de 30s.
2. **Cargar MP3 locales:** selecciona archivos `.mp3` desde tu dispositivo. Si los nombras `Artista - Título (Año).mp3` se añaden solos al mazo.
3. **Carpeta Cloud MP3 (Cloudflare R2 / servidor propio):** pega la URL base de tu carpeta en *Ajustes* y añade `audioUrl` + `startAt` (segundo de inicio del estribillo) a tus canciones en `songs.js` o en un `.json` importado.
