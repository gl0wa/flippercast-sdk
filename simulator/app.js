import { Workshop } from './workshop.js';
import { parse, compatibility, limits } from './dist/sdk.js';
import templates from './dist/templates.js';

const byId = id => document.getElementById(id);
const editor = byId('editor');
const status = byId('status');
const file = byId('file');
const host = {
  schemaVersion: '1.0.0', sdk: '1.1.0', runtime: '1.1.0', board: 'esp32-s2',
  permissions: ['signal.wifi', 'signal.subghz', 'controller.input', 'player.sd'],
};
const activity = byId('workshop');
let running;
let main;
let index;
let playing;
let turns;

function stopWorkshop() {
  running?.close();
  running = undefined;
  activity.hidden = true;
  byId('pad').classList.remove('workshop');
}

function show(result, detail) {
  byId('result').textContent = result;
  byId('detail').textContent = detail;
}

function handle(key) {
  if (!main || key === undefined) return;
  if (running) {
    running.input(key === 'Enter' ? 'ok' : key.slice(5).toLowerCase());
    return;
  }
  const delta = Number(key === 'ArrowRight') - Number(key === 'ArrowLeft');
  const ok = key === 'Enter';
  if (main.type === 'action') {
    if (!ok) return;
    const { count, sides } = main.action;
    const faces = Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);
    show(faces.reduce((a, b) => a + b), 'Roll ' + (++turns) + ' · ' + faces.join(' + '));
  } else if (main.type === 'signal') {
    index = (index + delta + main.bands.length) % main.bands.length;
    if (ok) turns++;
    show((-70 + turns * 7 % 25) + ' dBm', main.bands[index] + ' · Sample ' + (turns + 1));
  } else if (main.type === 'player') {
    index = (index + delta + 3) % 3;
    if (ok) playing = !playing;
    show('Track ' + (index + 1), playing ? 'Playing · Silent simulation' : 'Paused');
  } else {
    index = (index + delta + main.players) % main.players;
    if (ok) turns++;
    show('Player ' + (index + 1), 'Total presses · ' + turns);
  }
}

function clear(message, error = false) {
  stopWorkshop();
  main = undefined;
  status.textContent = message;
  status.classList.toggle('error', error);
  for (const id of ['name', 'permissions', 'hint']) byId(id).textContent = '';
  show('—', 'Preview inactive');
}

function preview(bytes, save = false) {
  try {
    const { manifest, main: view } = parse('package', bytes);
    if (save) {
      const link = document.createElement('a');
      link.download = manifest.id + '.fcp.json';
      link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/json' }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      return;
    }
    const reasons = compatibility(manifest, { ...host, mode: byId('mode').value });
    if (reasons.length) return clear('Incompatible · ' + reasons.join(', '), true);
    stopWorkshop();
    main = view;
    turns = index = 0;
    playing = false;
    status.classList.remove('error');
    status.textContent = 'Valid package · ' + bytes.length + ' bytes · v' + manifest.version;
    byId('name').textContent = manifest.name;
    byId('permissions').textContent = 'esp32-s2 · Permissions · ' + (manifest.permissions.join(', ') || 'None');
    byId('hint').textContent = {
      workshop: 'Use the arrows and OK · Click the screen for keyboard control',
      action: 'OK or Enter · ' + main.label,
      signal: '← → Switch band · OK Sample',
      player: '← → Change track · OK Play / pause',
      controller: '← → Select player · OK Press',
    }[main.type];
    if (main.type === 'workshop') {
      show('', '');
      activity.hidden = false;
      activity.setAttribute('aria-label', manifest.description);
      byId('pad').classList.add('workshop');
      running = Workshop.mount(activity, main.activity);
    } else if (main.type === 'action') show(main.action.count + 'd' + main.action.sides, manifest.description);
    else handle('');
  } catch (error) {
    clear(error.message, true);
  }
}

const bytes = () => new TextEncoder().encode(editor.value);
function loadTemplate() {
  editor.value = templates[byId('template').value];
  preview(bytes());
}
byId('template').onchange = loadTemplate;
byId('mode').onchange = byId('run').onclick = () => preview(bytes());
byId('save').onclick = () => preview(bytes(), true);
byId('open').onclick = () => file.click();
file.onchange = async () => {
  const selected = file.files[0];
  if (!selected) return;
  file.value = '';
  if (selected.size > limits.package) return clear('File exceeds 16 KiB', true);
  try {
    const data = new Uint8Array(await selected.arrayBuffer());
    editor.value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
    preview(data);
  } catch (error) {
    clear(error.message, true);
  }
};
editor.oninput = () => clear('Edited · Run preview to validate');
byId('pad').onclick = event => handle(event.target.dataset.key);
document.addEventListener('keydown', event => {
  if (event.target.matches('textarea, select, button, input')) return;
  if (['Enter', 'ArrowLeft', 'ArrowRight'].includes(event.key) ||
      (running && ['ArrowUp', 'ArrowDown'].includes(event.key))) {
    event.preventDefault();
    handle(event.key);
  }
});
loadTemplate();
