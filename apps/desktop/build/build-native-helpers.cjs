// Builds macOS native helpers into build/native/ (Apple silicon).
//
//   • computer use (native/computer-use/main.swift)
//   • dictation (native/dictation/main.swift)
//
// Off macOS, or without a Swift toolchain, exits 0 after a short note so
// packaging and Linux CI keep working; the app then reports those features
// unavailable.

const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync, rmSync, statSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const outDir = join(__dirname, 'native');

const HELPERS = [
  {
    name: 'computer-use',
    sources: [join(root, 'native', 'computer-use', 'main.swift')],
    output: join(outDir, 'qterm-computer-use'),
    minMacos: '14.0',
  },
  {
    name: 'dictation',
    sources: [join(root, 'native', 'dictation', 'main.swift')],
    output: join(outDir, 'qterm-dictation'),
    minMacos: '14.0',
  },
];

if (process.platform !== 'darwin') {
  console.warn('[native] not built: only builds on macOS');
  process.exit(0);
}
try {
  execFileSync('/usr/bin/xcrun', ['--find', 'swiftc'], { stdio: 'ignore' });
} catch {
  console.warn('[native] not built: no Swift toolchain');
  process.exit(0);
}

mkdirSync(outDir, { recursive: true });

for (const helper of HELPERS) {
  if (
    existsSync(helper.output) &&
    helper.sources.every((input) => statSync(helper.output).mtimeMs > statSync(input).mtimeMs)
  ) {
    continue;
  }
  const slices = [];
  try {
    for (const arch of ['arm64']) {
      const slice = `${helper.output}-${arch}`;
      execFileSync(
        '/usr/bin/xcrun',
        [
          'swiftc',
          '-swift-version',
          '5',
          '-O',
          '-target',
          `${arch}-apple-macos${helper.minMacos}`,
          ...helper.sources,
          '-o',
          slice,
        ],
        { stdio: ['ignore', 'inherit', 'inherit'] },
      );
      slices.push(slice);
    }
    execFileSync('/usr/bin/lipo', ['-create', ...slices, '-output', helper.output]);
    execFileSync('/usr/bin/strip', ['-x', helper.output]);
    console.log(`[${helper.name}] built`, helper.output);
  } catch (err) {
    console.warn(`[${helper.name}] not built: ${String(err.message || err).split('\n')[0]}`);
  } finally {
    for (const slice of slices) rmSync(slice, { force: true });
  }
}
