// Envia o instalador próprio (dist/installer/gameshmm-downloader-instalador.exe)
// como arquivo da release v<versão> no GitHub. É o download PRINCIPAL; o setup
// NSIS (gameshmm-downloader-setup-<versão>.exe + latest.yml) continua na mesma
// release porque o electron-updater precisa dele para atualizar quem já instalou.
//
// Uso (depois de `npm run build`/publish): GH_TOKEN=... node scripts/upload-installer.js
const fs = require('fs');
const path = require('path');
const https = require('https');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const { owner, repo } = (pkg.build && pkg.build.publish) || {};
const tag = `v${pkg.version}`;
const NAME = 'gameshmm-downloader-instalador.exe';
const file = path.join(root, 'dist', 'installer', NAME);
const token = (process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '').trim();

function request(opts, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(opts, res => {
      let out = '';
      res.on('data', d => { out += d; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) { try { resolve(out ? JSON.parse(out) : null); } catch { resolve(null); } }
        else reject(new Error(`${opts.method} ${opts.hostname}${opts.path} -> ${res.statusCode}: ${out}`));
      });
    });
    req.on('error', reject);
    if (body && typeof body.pipe === 'function') body.pipe(req); else req.end(body);
  });
}
const headers = extra => ({
  Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
  'User-Agent': 'gameshmm-downloader-release-script', 'X-GitHub-Api-Version': '2022-11-28', ...extra,
});

(async () => {
  if (!owner || !repo) throw new Error('build.publish.owner/repo não configurado no package.json');
  if (!token) throw new Error('GH_TOKEN não definido — o instalador não foi enviado.');
  if (!fs.existsSync(file)) throw new Error(`Falta ${file}. Rode "npm run installer" antes.`);

  const release = await request({ hostname: 'api.github.com', path: `/repos/${owner}/${repo}/releases/tags/${tag}`, method: 'GET', headers: headers() });
  // Substitui um upload anterior com o mesmo nome (reexecução do release).
  for (const a of (release.assets || []).filter(a => a.name === NAME)) {
    await request({ hostname: 'api.github.com', path: `/repos/${owner}/${repo}/releases/assets/${a.id}`, method: 'DELETE', headers: headers() });
  }
  const size = fs.statSync(file).size;
  console.log(`[upload-installer] Enviando ${NAME} (${(size / 1048576).toFixed(0)} MB) para ${tag}...`);
  await request({
    hostname: 'uploads.github.com', path: `/repos/${owner}/${repo}/releases/${release.id}/assets?name=${NAME}`, method: 'POST',
    headers: headers({ 'Content-Type': 'application/vnd.microsoft.portable-executable', 'Content-Length': size }),
  }, fs.createReadStream(file));
  console.log('[upload-installer] Pronto.');
})().catch(e => { console.error(`[upload-installer] ${e.message}`); process.exit(1); });
