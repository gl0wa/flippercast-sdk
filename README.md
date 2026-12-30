# FlipperCast SDK

Build and check declarative TV apps for [FlipperCast](https://github.com/gl0wa/flippercast). SDK 1.0.0 includes five versioned contracts, a local packaging CLI, a browser module and a simulator. Experimental software. Hardware support and Cast registration are outside this repository.

[Contract](CONTRACT.md) · [Schemas](schemas/1.0.0) · [Valid fixtures](examples) · [Invalid fixtures](test/invalid) · [Builds and browser downloads](https://github.com/gl0wa/flippercast-sdk/actions/workflows/check.yml)

## Five-minute app walkthrough

Use Node.js 24.24.0 and npm on macOS or Linux. The build downloads locked npm dependencies once. Build and test scripts need no package registry after installation. Chrome is required only for the browser test. No npm publication or account is required.

```sh
git clone https://github.com/gl0wa/flippercast-sdk.git
cd flippercast-sdk
npm ci --ignore-scripts --no-audit --no-fund
npm run build
node bin/flippercast.js init dice my-dice.fcp.json
npm run simulator
```

1. Open [the simulator](http://127.0.0.1:4173) in a modern browser. Choose **Open file** and load `my-dice.fcp.json`. The other templates are `signal`, `player` and `controller`.
2. Change `manifest.id` to a name under a domain you control, e.g. `org.example.tabletop` for a test. Edit the author, project source, license, name and description. Set `main.action.count` to 2. Choose **Run preview** and press **OK** to roll. Try both modes. Change the count to 9 and run again to see the validation error.
3. Restore a valid count and select **Export package**. Save the download as `tabletop.fcp.json` in the repository root. Stop the simulator with Ctrl+C. Exporting writes fresh bytes, so always regenerate the release after edits.
4. Build a verified local catalog in a new directory. Replace the example catalog ID, name, publisher and public HTTPS repository URL with your own before sharing.

```sh
node bin/flippercast.js catalog out \
  --namespace org.example.store --name "Tabletop Games" \
  --publisher "Example Studio" --source https://github.com/example/tabletop \
  tabletop.fcp.json
node bin/flippercast.js verify out/catalog.json examples/capabilities.json
```

5. Copy the index and referenced files together to a local snapshot or your chosen static HTTPS origin. Keep each version at a fresh immutable filename or snapshot. For a public submission, review the [catalog project](https://github.com/gl0wa/flippercast-catalog) and submit a PR explicitly using your own GitHub account. The tools never upload files.

**Simulator scope** — The page binds to loopback and has no backend, telemetry, external fonts or network APIs for packages. Tap the remote or press arrows and Enter with page focus. Signal readings, controller slots, playback state and the esp32-s2 capability profile are synthetic. Hybrid mode exercises compatibility only. There is no Google CAF, real audio, device discovery or hardware access. Real hybrid receivers depend on proprietary Google services. The standalone SDK has no vendor runtime dependency beyond the host browser or Node.js.

## Build an offline catalog

`catalog` takes all four flags once. `--namespace` sets the catalog's dotted `id` and leaves app IDs unchanged. The source URL is metadata only. For multiple apps, list the files in the desired release order, for example `tabletop.fcp.json tools/signal.fcp.json` in place of the last argument above.

Supply 1–64 regular packages with distinct app IDs and distinct lowercase basenames such as `signal.fcp.json`. Each basename becomes a sibling of `catalog.json`. The CLI rejects package symlinks, `..` path components, invalid metadata and existing destinations. It checks the 16 KiB package and 256 KiB serialized catalog limits before creating the directory.

Use a local filesystem with hard links. The CLI copies the original bytes, reads back and verifies the releases, then links the completed index into place as `catalog.json`. It attempts cleanup on errors or Ctrl+C. A forced stop may leave an incomplete directory. Discard it if the index is missing, otherwise run `verify` before using it. Always rebuild into a fresh directory.

## Verify and integrate

```sh
npm test
node bin/flippercast.js verify examples/catalog.json examples/capabilities.json
node bin/flippercast.js --help
```

`validate` checks a single document. `verify` reads each referenced sibling package, checks exact size, digest and manifest, and optionally checks a supplied host profile. Failure exits nonzero. `pack` preserves bytes and refuses existing output directories. See [CONTRACT.md](CONTRACT.md) for parsing, update and rollback requirements.

Copy `dist/sdk.js`, `dist/THIRD_PARTY.txt` and [LICENSE](LICENSE) from a pinned build into a web app. Load the module locally. Use a host-controlled byte limit before buffering downloads.

```js
import { parse, compatibility, verifyPackage } from './sdk.js';

export async function inspect(catalogBytes, hostBytes, appId, packageBytes) {
  const catalog = parse('catalog', catalogBytes);
  const host = parse('capabilities', hostBytes);
  const release = catalog.releases.find(item => item.manifest.id === appId);
  if (!release) throw new Error('Unknown app');
  const reasons = compatibility(release.manifest, host);
  if (reasons.length) throw new Error(reasons.join(', '));
  return verifyPackage(packageBytes, release);
}
```

The host still owns source selection, approval, quotas, storage and all capability enforcement. A digest only establishes consistency with the supplied release.

## Build and fork

Fork the repository, pin your downstream consumer to a reviewed commit and use the same commands as [CI](.github/workflows/check.yml). Build scripts compile local JSON Schema with Ajv and bundle the validators and SHA-256 implementation with esbuild. Runtime code needs no dynamic compiler or remote schema lookup. CI runs Chrome from the Ubuntu runner, logs tool versions, validates fixtures, rebuilds to check determinism and uploads the browser module with commit revision, licenses and SHA-256 checksums. Extract the artifact and run `sha256sum --check SHA256SUMS` or `shasum -a 256 -c SHA256SUMS` from its directory. Check the revision against your trusted source. PR workflows receive read-only repository permissions. Keep credentials, personal media, private catalogs and device configuration outside source control.

MIT licensed. Third-party components retain their own terms.

[Core](https://github.com/gl0wa/flippercast) · [Receiver](https://github.com/gl0wa/flippercast-receiver) · [Apps](https://github.com/gl0wa/flippercast-apps) · [Catalog](https://github.com/gl0wa/flippercast-catalog) · [Dice](https://github.com/gl0wa/flippercast-dice)

Browser builds preserve identifiers and formatting. The generated validators come from the versioned schemas via Ajv standalone. Inspect the handwritten checks in [src/sdk.js](src/sdk.js) and reproduce the shipped module with `npm ci --ignore-scripts && npm run build`.
