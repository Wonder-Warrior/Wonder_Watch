# Third-Party Licenses & Attribution

WonderWatch incorporates or loads the following third-party open-source libraries and public metadata APIs:

## 1. Anime4K / anime4k-webgpu (MIT License)
Used internally to power the real-time GPU video Upscaler.

- Original Anime4K Algorithm: Copyright (c) 2019-2021 bloc97
- `anime4k-webgpu`: MIT License (https://github.com/Anime4KWebBoost/Anime4K-WebGPU)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.

## 2. uBlock Origin Lite (GNU GPL v3)
Bundled as a standalone WebView2 browser extension in `desktopclient/extensions/ublock-origin/`.
- Author: Raymond Hill
- License: GNU General Public License v3.0 (see `desktopclient/extensions/ublock-origin/LICENSE.txt`)
- Upstream source: https://github.com/uBlockOrigin/uBOL-home

## 3. Android Content Filter Lists (`androidclient/app/src/main/assets/shield/`)
Static domain and URL pattern lists used for local request filtering on Android.
- Compiled from community-maintained open-source filter lists (such as EasyList / Peter Lowe / AdGuard-compatible lists, typically licensed under CC BY-SA 3.0 or GPLv3).

## 4. Microsoft Edge WebView2 SDK
- `Microsoft.Web.WebView2.Core.dll`, `Microsoft.Web.WebView2.WinForms.dll`, `WebView2Loader.dll`
- Licensed under the Microsoft Edge WebView2 SDK License Terms.

## 5. CDN Libraries
- **hls.js** — Apache-2.0 License
- **PeerJS** — MIT License
- **Tailwind CSS** — MIT License
- **Font Awesome Free** — CC BY 4.0 / SIL OFL 1.1 / MIT
- **Firebase JS SDK** — Apache-2.0 License

## 6. Public Metadata APIs
- **AniList GraphQL API** (`https://graphql.anilist.co`) — Non-commercial anime metadata
- **Jikan API** (`https://api.jikan.moe`) — Unofficial MyAnimeList metadata API (MIT)
- **AniSkip API** (`https://api.aniskip.com`) — Community Opening/Ending timestamp database
