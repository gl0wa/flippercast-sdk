import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import standalone from 'ajv/dist/standalone/index.js';
import { build } from 'esbuild';

// Compile trusted, local schemas at build time. Clients never compile user code.
const ajv = new Ajv2020({ strict: true, ownProperties: true, code: { source: true } });
// The 1.1 package schema delegates existing views to the original schema.
ajv.addSchema(JSON.parse(readFileSync('schemas/1.0.0/package.json')));
const validators = {};
for (const kind of ['common', 'manifest', 'package', 'release', 'catalog', 'capabilities']) {
  const version = kind === 'package' ? '1.1.0' : '1.0.0';
  const schema = JSON.parse(readFileSync(`schemas/${version}/${kind}.json`));
  ajv.addSchema(schema);
  if (kind !== 'common') validators[kind] = schema.$id;
}
mkdirSync('dist', { recursive: true });
writeFileSync('dist/validators.cjs', standalone(ajv, validators));
const result = await build({
  entryPoints: ['src/sdk.js'], outfile: 'dist/sdk.js', bundle: true,
  format: 'esm', platform: 'browser', target: 'es2020', metafile: true, minify: false,  banner: { js: '// FlipperCast SDK. Generated from src/sdk.js and schemas/ by scripts/build.js. See THIRD_PARTY.txt.' },
});
const dependencies = new Set(Object.keys(result.metafile.inputs)
  .filter(path => path.startsWith('node_modules/'))
  .map(path => path.match(/^node_modules\/(?:@[^/]+\/)?[^/]+/)[0]));
const notices = [...dependencies].sort().map(dir =>
  dir.slice('node_modules/'.length) + '\n' + readFileSync(dir + '/LICENSE', 'utf8'));
writeFileSync('dist/THIRD_PARTY.txt', notices.join('\n\n'));

const templates = Object.fromEntries(['dice', 'signal', 'player', 'controller', 'workshop'].map(kind =>
  [kind, readFileSync('templates/' + kind + '.fcp.json', 'utf8')]));
writeFileSync('dist/templates.js', 'export default ' + JSON.stringify(templates) + ';\n');
