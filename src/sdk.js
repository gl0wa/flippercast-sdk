import validators from '../dist/validators.cjs';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

export const limits = Object.freeze({
  package: 16384, manifest: 16384, release: 16384, capabilities: 16384, catalog: 262144,
});
const supported = '1.0.0';

function checkKind(kind) {
  if (typeof kind !== 'string' || !Object.hasOwn(limits, kind)) {
    throw new Error('Expected kind ' + Object.keys(limits).join(', '));
  }
}

// JSON.parse establishes grammar. Scan the original tokens too, since parsing
// alone can silently coalesce escaped keys or round fractional numbers.
function decode(text) {
  const value = JSON.parse(text);
  const stack = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}[\]]|-?[0-9][0-9.eE+-]*/g)) {
    const [token, colon] = match;
    switch (token[0]) {
      case '{': case '[':
        if (stack.length >= 12) throw new Error('JSON nesting exceeds 12');
        stack.push(new Set());
        break;
      case '}': case ']':
        stack.pop();
        break;
      case '"': {
        const string = JSON.parse(colon ? token.slice(0, -colon.length) : token);
        if (/[\uD800-\uDFFF]/u.test(string)) throw new Error('Unpaired Unicode surrogate');
        if (colon) {
          const keys = stack[stack.length - 1];
          if (keys.has(string)) throw new Error('Duplicate JSON key');
          keys.add(string);
        }
        break;
      }
      default:
        if (!/^(0|[1-9][0-9]*)$/.test(token) || !Number.isSafeInteger(Number(token))) {
          throw new Error('Expected unsigned decimal integer');
        }
    }
  }
  return value;
}

function permissionsFor(main) {
  switch (main.type) {
    case 'action': return [];
    case 'signal': return main.bands.map(band => 'signal.' + band);
    case 'player': return ['player.sd'];
    case 'controller': return ['controller.input'];
  }
}

function schemaError({ instancePath, keyword, params, message }) {
  const path = instancePath || '/';
  if (keyword === 'const' && path.endsWith('/schemaVersion')) {
    return path + ' unsupported schema version, expected ' + supported;
  }
  if (keyword === 'additionalProperties') {
    return path + ' unexpected property ' + JSON.stringify(params.additionalProperty.slice(0, 64));
  }
  return path + ' ' + message;
}

function inspect(kind, value) {
  checkKind(kind);
  const check = validators[kind];
  if (!check(value)) return check.errors.map(schemaError);
  const errors = [];
  if (kind === 'package') {
    const expected = permissionsFor(value.main);
    const actual = value.manifest.permissions;
    if (expected.length !== actual.length || !expected.every(p => actual.includes(p))) {
      errors.push('/manifest/permissions expected ' + JSON.stringify(expected));
    }
  }
  if (kind === 'catalog') {
    const ids = new Set();
    const paths = new Set();
    for (const [i, release] of value.releases.entries()) {
      if (ids.has(release.manifest.id)) errors.push('/releases/' + i + ' duplicate app ID');
      if (paths.has(release.path)) errors.push('/releases/' + i + ' duplicate path');
      paths.add(release.path);
      ids.add(release.manifest.id);
    }
  }
  return errors;
}

function assertValid(kind, value) {
  const errors = inspect(kind, value);
  if (errors.length) throw new Error(errors.join('\n'));
  return value;
}

export function parse(kind, bytes) {
  checkKind(kind);
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > limits[kind]) {
    throw new Error('Expected Uint8Array up to ' + limits[kind] + ' bytes');
  }
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  return assertValid(kind, decode(text));
}

// For JSON values in editors. Always parse original bytes at the trust boundary.
export function validate(kind, value) {
  try {
    const errors = inspect(kind, value);
    if (!errors.length) parse(kind, new TextEncoder().encode(JSON.stringify(value)));
    return { valid: !errors.length, errors };
  } catch (error) {
    return { valid: false, errors: [error.message] };
  }
}

function satisfies(version, range) {
  const [major, minor, patch] = version.split('.').map(Number);
  const [base, minMinor, minPatch] = range.slice(1).split('.').map(Number);
  return major === base && (minor > minMinor || (minor === minMinor && patch >= minPatch));
}

export function compatibility(manifest, capabilities) {
  assertValid('manifest', manifest);
  assertValid('capabilities', capabilities);
  const reasons = [];
  for (const key of ['runtime', 'sdk']) {
    if (!satisfies(capabilities[key], manifest[key])) reasons.push(key + ' requires ' + manifest[key]);
  }
  if (!manifest.modes.includes(capabilities.mode)) reasons.push('Unsupported mode ' + capabilities.mode);
  if (!manifest.boards.includes('any') && !manifest.boards.includes(capabilities.board)) {
    reasons.push('Unsupported board ' + capabilities.board);
  }
  for (const p of manifest.permissions) {
    if (!capabilities.permissions.includes(p)) reasons.push('Missing capability ' + p);
  }
  return reasons;
}

export async function makeRelease(bytes, path) {
  const { manifest } = parse('package', bytes);
  return assertValid('release', {
    schemaVersion: supported, manifest, path, size: bytes.byteLength, sha256: bytesToHex(sha256(bytes)),
  });
}

function equal(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  return Array.isArray(a) === Array.isArray(b) && Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
}

export async function verifyPackage(bytes, release) {
  assertValid('release', release);
  if (!(bytes instanceof Uint8Array) || bytes.byteLength !== release.size) throw new Error('Size mismatch');
  if (bytesToHex(sha256(bytes)) !== release.sha256) throw new Error('SHA-256 mismatch');
  const pkg = parse('package', bytes);
  if (!equal(pkg.manifest, release.manifest)) throw new Error('Manifest mismatch');
  return pkg;
}

