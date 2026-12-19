// Puts ripgrep at build/native/rg for the app to ship (scripts/build-dmg.sh
// copies it into the bundle's helpers). A pinned release, checked against its
// SHA-256 before use. Apple silicon only, like the rest of the build.
//
// Off macOS, or without network, exits 0 after a short note: the app then
// uses the user's rg, else its own slower scan.

const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const VERSION = '15.1.0';
const TARGET = 'aarch64-apple-darwin';
const SHA256 = '378e973289176ca0c6054054ee7f631a065874a352bf43f0fa60ef079b6ba715';
const NAME = `ripgrep-${VERSION}-${TARGET}`;
const URL = `https://github.com/BurntSushi/ripgrep/releases/download/${VERSION}/${NAME}.tar.gz`;

const outDir = join(__dirname, 'native');
const output = join(outDir, 'rg');
const stamp = join(outDir, 'rg.version');

if (process.platform !== 'darwin') {
  console.warn('[ripgrep] not fetched: only builds on macOS');
  process.exit(0);
}
if (existsSync(output) && existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === VERSION) {
  process.exit(0);
}

const work = mkdtempSync(join(tmpdir(), 'qterm-rg-'));
try {
  const archive = join(work, `${NAME}.tar.gz`);
  execFileSync('/usr/bin/curl', ['-fsSL', '--retry', '2', '-o', archive, URL], { stdio: 'inherit' });
  const sum = createHash('sha256').update(readFileSync(archive)).digest('hex');
  if (sum !== SHA256) throw new Error(`checksum mismatch (${sum})`);
  const extracted = join(work, 'x');
  mkdirSync(extracted);
  execFileSync('/usr/bin/tar', ['-xzf', archive, '-C', extracted, `${NAME}/rg`]);
  mkdirSync(outDir, { recursive: true });
  copyFileSync(join(extracted, NAME, 'rg'), output);
  chmodSync(output, 0o755);
  writeFileSync(stamp, `${VERSION}\n`);
  console.log('[ripgrep] fetched', output);
} catch (err) {
  console.warn(`[ripgrep] not fetched: ${String(err.message || err).split('\n')[0]}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
