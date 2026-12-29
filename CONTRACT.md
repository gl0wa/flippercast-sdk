# FlipperCast SDK integration contract 1.0.0

Branch `feat/sdk-v1`. Copy [the package](examples/dice.fcp.json), [release](examples/release.json), [catalog](examples/catalog.json) and [host capabilities](examples/capabilities.json) verbatim as starting fixtures. Each is a single UTF-8 JSON document. All shown keys required, no other keys except optional `extensions` on each versioned object (map of reverse-DNS keys to short strings). No archives, scripts, external assets or loading URLs from metadata. Render all strings as text.

* Manifest IDs and catalog IDs are lower-case dotted names, 2+ segments beginning with letters, remaining characters a-z, digits or hyphen, max 64 total. Stable versions only, e.g. 1.0.0. Runtime and SDK constraints are caret ranges on stable major >=1. SDK and runtime currently 1.0.0. Modes are one or both of `local` and `hybrid`. Boards are [`any`] or a list of profile slugs such as `esp32-s2`. Category is `games`, `tools`, `media` or `education`. Inline artwork uses 1–4 uppercase letters/digits and #RRGGBB. Entry always `main`.
* Main is exactly the example action (count 1–8, sides 2–100, label up to 32 chars, OK/select/Enter invokes it) or one of the following built-in views. Dispatch by main.type, never app ID. Permissions must be the exact set for that view. No implicit grants. Require matching host permissions and user consent before use.

| Main object | Manifest permissions |
| --- | --- |
| Example action | [] |
| {"type":"signal","bands":["wifi","subghz"]} | ["signal.wifi","signal.subghz"] (either band alone also allowed with its permission) |
| {"type":"player"} | ["player.sd"] |
| {"type":"controller","players":2} | ["controller.input"] (1–4 players) |

* Release embeds the entire manifest. Path is a relative lowercase basename ending in `.fcp.json`, max 96 chars, next to the index. Size and lower-case SHA-256 cover **exact package bytes**, including whitespace. Never reserialize before verification. Require manifest equality. One release per ID per catalog, max 64 entries. Package max 16 KiB, catalog 256 KiB. Source is a public HTTPS repository URL without credentials, query or fragment. No automatic fetch.
* Browser ESM integration target is `dist/sdk.js` (single file, build with `npm ci && npm run build`). Exports `validate(kind, value)` returning `{valid, errors: string[]}`, `parse(kind, bytes)` returning validated value or throwing, `compatibility(manifest, capabilities)` returning string[] of reasons, async `makeRelease(bytes, path)` returning release and async `verifyPackage(bytes, release)` returning validated package or throwing. Bytes are Uint8Array. Kinds: `package`, `manifest`, `release`, `catalog`, `capabilities`. Use parse for untrusted input.
* CLI target after build: `node bin/flippercast.js validate package examples/dice.fcp.json`, `node bin/flippercast.js pack examples/dice.fcp.json out` writes package (same basename) and release.json, `node bin/flippercast.js verify examples/catalog.json` verifies local files.
