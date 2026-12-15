# WonderWatch

**WonderWatch** is a non-commercial, 100% client-side anime metadata tracker, personal local/self-hosted media player (Bring-Your-Own-Stream), and hash-verified Watch Together companion.

## Legal & Architecture Principles
- **Zero Hosted or Unauthorized Content:** WonderWatch does not host, index, scrape, proxy, or distribute copyrighted video streams.
- **100% Client-Side Media Sources:** Local video files, imported local folders, and personal media server URL templates (e.g., Jellyfin, Plex, local NAS) are stored exclusively in the user's browser (`localStorage` / IndexedDB) and are never sent to any backend server or Watch Together room.
- **Hash-Verified Watch Together:** Synchronizes playback timestamps, play/pause state, ephemeral plain-text chat, and a one-way SHA-256 hash of `(anilist_id + episode + duration)` over WebRTC. Every participant loads their own local or personal media independently.
- **Official Public Metadata:** Series titles, cover art, synopses, airing schedules, and official links are fetched from public non-commercial metadata APIs (AniList GraphQL API, Jikan API, and AniSkip API).

## Clients
- **Web:** Static HTML/JS client (`index.html`, `watch.html`, `library.html`, `settings.html`)
- **Desktop (Windows x64):** Native WebView2 companion in `desktopclient/`
- **Android:** Native WebView companion in `androidclient/`

## Licenses & Attribution
- WonderWatch source code is licensed under the [MIT License](LICENSE).
- Third-party open-source components (including Anime4K / `anime4k-webgpu`, uBlock Origin Lite, and CDN libraries) and API attributions are documented in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
