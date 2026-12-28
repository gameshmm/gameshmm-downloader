// Gera dist/installer/gameshmm-downloader-instalador.exe
// Pré-requisito: `npm run build` (gera o setup NSIS em dist/).
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = path.join(__dirname, '..');
const { version } = require(path.join(root, 'package.json'));
const setup = path.join(root, 'dist', `gameshmm-downloader-setup-${version}.exe`);
if (!fs.existsSync(setup)) { console.error(`Falta ${setup}. Rode "npm run build" antes.`); process.exit(1); }

fs.mkdirSync(path.join(__dirname, 'payload'), { recursive: true });
fs.copyFileSync(setup, path.join(__dirname, 'payload', 'setup.exe'));
fs.mkdirSync(path.join(__dirname, 'assets', 'fonts'), { recursive: true });
for (const f of fs.readdirSync(path.join(root, 'assets', 'fonts'))) fs.copyFileSync(path.join(root, 'assets', 'fonts', f), path.join(__dirname, 'assets', 'fonts', f));
for (const f of ['icon.ico', 'icon.png']) fs.copyFileSync(path.join(root, 'assets', f), path.join(__dirname, 'assets', f));

const cli = require.resolve('electron-builder/cli.js', { paths: [root] });
const r = spawnSync(process.execPath, [cli, '--win'], {
  cwd: __dirname, stdio: 'inherit', env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' },
});
process.exit(r.status ?? 1);
