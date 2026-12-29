# webOS bridge for AquaPlay IPTV (unofficial)

Runs the Samsung (Tizen) release of [AquaPlay IPTV] on LG webOS through a
small **webOS bridge**

This repository contains only the bridge and its build tools. AquaPlay is
not included and no installable package is published. `node tools/fetch.mjs`
downloads the pinned release from the developer's own releases page and
checks its SHA-256. The package is then built and used on your own machine.
The bridge loads in place of Samsung's platform script and everything else
stays as released

## Licence and trademarks

AquaPlay is its developer's work and copyright. It is freeware under its own
[licence](AquaPlay-LICENSE.txt), which covers only the unmodified package.
The downloaded package in `vendor/` and everything built from it (`dist/`,
`out/`, the `.ipk`) stays under that licence. Use the built `.ipk` on your
own TVs and don't share it

This project does not condone piracy. AquaPlay comes only from the
developer's own releases and the bridge leaves AquaPlay's premium and
licence checks alone

The bridge and its build tools (everything this repository tracks) are
free software under the [GNU GPL v3](COPYING): use and change them freely,
but whoever distributes them, or anything built on them, must pass on the
source and these same freedoms, so nobody can turn them into a paid closed
product

This is an independent project, not made or endorsed by the AquaPlay
developer, Samsung or LG. AquaPlay is a trademark of its developer. Samsung
and Tizen are trademarks of Samsung Electronics. LG and webOS are trademarks
of LG Electronics. The names only say what the bridge works with

## How it works

AquaPlay picks its platform at start: `isTizen = !!webapis.avplay`. Its Tizen
path is the one tuned for TV remotes and native playback, so the bridge
(`src/bridge/`, no runtime dependencies) makes webOS look like a Samsung TV:

| AquaPlay uses (Tizen) | The bridge does on webOS |
|---|---|
| `webapis.avplay` + `<object type="application/avplayer">` | Native `<video>` at the `setDisplayRect` rectangle → webOS hardware pipeline (HLS, MPEG-TS, MP4, MKV, HEVC, AC-3/E-AC-3). Full state machine, listeners, tracks, stream info, `GET_LIVE_DURATION`, AVPlay error names |
| Remote keys (`keyCode`, Back = 10009) | webOS codes are identical except Back (461 → 10009) |
| `tizen.application.exit()` | `window.close()` |
| `tizen.systeminfo`, `tvinputdevice`, `websetting` | Minimal shims |
| Self-update (downloads the Samsung `.wgt`) | Off through AquaPlay's own `AQUAPLAY_UPDATE` switch; updates come as a new `.ipk` |
| `filesystem`, `download`, `archive`, `productinfo`, `tvinfo` | Deliberately absent; AquaPlay takes its non-Tizen path for each. Premium/licence logic is untouched |

## Building

Node.js 24 and npm, nothing else; packaging uses Node's stdlib

```sh
npm ci                        # dev tools, 7 exact-pinned packages
node tools/fetch.mjs          # download + verify the pinned AquaPlay release (network)
npm test                      # unit tests
npx tsc --noEmit              # typecheck
node tools/build.mjs          # bundle AquaPlay + the bridge into dist/
node tools/ipk.mjs            # pack out/com.aquaplay.webos_<ver>_all.ipk
```

Preview in a desktop browser (arrows, Enter, Esc = Back, PgUp/PgDn = CH+/-):

```sh
node tools/build.mjs --dev && node tools/serve.mjs
# app on http://127.0.0.1:8080, mock provider on :8081 (Xtream demo/demo)
```

`e2e/drive.mjs` scripts a remote-control session against the preview with
screenshots (Playwright; `npx playwright install chromium` once). Steps:
`up down left right ok back red green yellow blue chup chdown play pause
info`, `hold:ok`, `wait:<ms>`, `type:<urlencoded>`, `shot:<label>`,
`eval:<js>`

For live tries use public test playlists:

- [m3u-ip.tv demo] for codec, EPG and catch-up test streams
- [iptv-org] and [Free-TV/IPTV] for officially free channels

## Installing on the TV

With root and telnet on port 23 (RootMyTV / Homebrew Channel):

```sh
node tools/tv.mjs <tv-ip> install
```

It pushes the `.ipk` over the telnet session (base64, MD5-verified), installs
it with `luna://com.webos.appInstallService/dev/install`, waits for the new
bridge to be in place and launches the app. `tools/tv.mjs` also knows
`launch`, `close`, `remove`, `logs` and `shell-cmd '<cmd>'`

Without root, the same `.ipk` installs with Homebrew Channel,
[Device Manager] or LG's `ares-install` in Developer Mode

## Updating to a new AquaPlay release

```sh
node tools/update-check.mjs           # newer release? shows its notes and sha256
node tools/update-check.mjs --apply   # pin it in aquaplay.lock.json
```

Then fetch, test, build, pack and install as above. The build refuses a file
whose hash does not match, and checks the **AquaPlay contract** the bridge
relies on (15 element ids such as `#prog-info`, `#osd-name`, and functions
such as `Store.factoryReset`, `EPG.nowNext`). If a release renames any of
them the build stops and lists them, so nothing breaks silently on a TV.
Most releases need no bridge change at all

Build with `UPDATE_NOTICE=1` and the app itself says when it has fallen behind:
at every start, for two seconds, once a newer AquaPlay release is three days old.
It then asks GitHub once a day. Without the switch, the default, nothing is shown
and GitHub is never asked: right for a TV whose owner should not have to care

## Info card (programme lookup)

Info opens the programme's guide text in AquaPlay's own panel; pressing it again
looks the programme up online, keyless, in AquaPlay's interface language:
Cinemeta (a public, IMDb-based metadata service, with its image service) and
TMDB (through a public community API, already localized) for films and series,
Wikidata and Wikipedia for localized titles, plots and TV programmes, MyMemory for
machine translation when a language is missing. Titles are read in all 26 languages
AquaPlay has: seasons and episodes in either order, SxxEyy, years, age ratings.
Every word the bridge knows is in one table, `src/languages.ts`, one row a language;
the build adds words of your own from `local/words.json` when there is one.
Only confident matches are shown; failures are never cached. AquaPlay's own
Clear cache / Reset settings / Reset everything also clear the bridge's data

| Key | Small | Big | Alternatives | Detail |
|---|---|---|---|---|
| Info | big | lookup | detail | small |
| OK | show more | show less | show more | show less |
| Back | close | small | big | alternatives |

The Show more / Show less button appears only when text is hidden; without it OK
closes the card and Info skips the detail step. Descriptions AquaPlay cuts beside the
channel list and in the full-screen info bar fade out and name the key that shows the
rest. Beside the channel list Info held down opens AquaPlay's own guide, as its Info
does. In live full screen OK or Info first extends the info bar in place: up and down
scroll a very long text, Back makes it small and OK closes it. Only Info on the big panel
goes online; held down, there or on the card, it searches again. The search line shows
each try, and what it finds by leaving words out is only offered as similar

## Supply chain

- The app ships **no npm code**: AquaPlay's files + the bridge, nothing else
- Dev tools: esbuild, typescript, @playwright/test, all exact-pinned (7 packages total)
- `.npmrc`: `ignore-scripts`, `save-exact`, `min-release-age=7` (blocks freshly published versions)
- `npm audit signatures` and `npm audit` come clean after `npm ci`
- The AquaPlay release is pinned by SHA-256; the zip reader rejects path traversal
- Packaging uses Node's stdlib (no `ares-cli` dependency tree)

## webOS-specific additions

- **Magic Remote**: AquaPlay's own pointer mode, which it switches off on TVs,
  is on: click any item, scroll with the wheel, drag the seek bar
- **HLS subtitles**: webOS hides WebVTT subtitle renditions; the bridge reads
  them and hands them to AquaPlay's subtitle renderer, synced to the picture
- **Audio track names**: read from the stream when webOS does not report them
- **Parental control**: AquaPlay's adult check learns group names in all its
  languages, plus your own words (`webos.adult.words` in the app's local storage, a
  comma-separated list; cleared by AquaPlay's own "Reset everything")

## Known gaps

- **Portals and channels that need their own User-Agent or headers**:
  a page cannot set them on webOS; would need a webOS JS service (proxy)
- **Free memory** is not reported, so AquaPlay's low-memory pauses do not trigger
- **Catch-up/start-over**: wired to the native player, not verified yet

[AquaPlay IPTV]: https://github.com/AquaPlayIPTV/aquaplay-samsung
[m3u-ip.tv demo]: https://m3u-ip.tv/demo-pl.php?lang=en
[iptv-org]: https://github.com/iptv-org/iptv
[Free-TV/IPTV]: https://github.com/Free-TV/IPTV
[Device Manager]: https://github.com/webosbrew/dev-manager-desktop
