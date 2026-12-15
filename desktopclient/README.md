# WonderWatch Desktop Client (Windows x64)

Dedicated native Windows desktop companion for **WonderWatch**, a personal anime metadata tracker and Bring-Your-Own-Stream (BYOS) media player built with WebView2.

## Features
- **Bring-Your-Own-Stream (BYOS) & Local Video Playback**: Connect your own self-hosted media servers (Jellyfin, Plex, local NAS) via client-side `localStorage` templates, or play local `.mp4`, `.webm`, and `.mkv` files directly.
- **Hardware-Accelerated Video & Real-Time GPU Upscaler**: High-performance GPU preference enabled automatically for crisp playback and optional WebGPU/WebGL real-time upscaling (powered internally by Anime4K).
- **Official Metadata & External Links**: Powered exclusively by the official AniList GraphQL API and Jikan/MyAnimeList API, with quick links to official platforms and trailers.
- **Discord Rich Presence**: Displays the anime and episode you are currently watching on Discord.
- **Watch Together & Voice Chat**: Sync episode timestamps with friends over WebRTC while each participant plays from their own local file or custom media source.
- **Dark Immersion**: Tailored Windows 10/11 dark title bar and animated startup splash with zero white flash.
- **Borderless Fullscreen**: One-key toggle with `F11` (automatically synchronized with HTML5 player fullscreen).
- **Persistent Window State**: Remembers your last window size, position, and maximized state across restarts.
- **Quick Shortcuts**:
  - `F11` — Toggle borderless fullscreen
  - `Alt+H` — Return to WonderWatch Home
  - `F5` / `Ctrl+R` — Reload page

## Installation & Running
- **Installer (Recommended)**: Run **`WonderWatch-Setup-win-x64.exe`** to install WonderWatch with Start Menu & Desktop shortcuts.
- **Portable**: Run **`WonderWatch.exe`** directly from the `desktopclient` folder (requires Microsoft Edge WebView2 Runtime, pre-installed on Windows 11 and modern Windows 10).

## Building from Source
Run `powershell -ExecutionPolicy Bypass -File desktopclient\build.ps1` from the repository root to compile `WonderWatch.exe`, bump `version.json`, and package `WonderWatch-Setup-win-x64.exe`.

## Licenses & Attribution
See `LICENSE` and `THIRD_PARTY_LICENSES.md` included with this installation for open-source license notices (MIT, GPLv3) and API attributions.
