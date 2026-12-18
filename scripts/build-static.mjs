import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build, transformWithOxc } from 'vite';

const root = process.cwd();
const out = path.join(root, 'dist');

const prepaint = await build({
  configFile: false,
  publicDir: false,
  build: { target: 'es2022', write: false, minify: true,
    lib: { entry: path.join(root, 'src/prepaint.ts'), formats: ['iife'], name: 'StilltypePrepaint' } },
});

const paintOutput = Array.isArray(prepaint) ? prepaint[0] : prepaint;
const paintScript = paintOutput.output.find((file) => file.type === 'chunk').code;

await build({
  configFile: false,
  publicDir: false,
  plugins: [{ name: 'inline-prepaint', transformIndexHtml: { order: 'pre', handler: (html) => html.replace('<script data-prepaint></script>', `<script>${paintScript}</script>`) } }],
  build: {
    target: 'es2022', assetsInlineLimit: 0, cssMinify: false, sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// },
            { name: 'effect', test: /node_modules\/effect\// },
            { name: 'vocabulary', test: /\/src\/(words|domain-values|passage-options)\.ts$/ },
          ],
        },
      },
    },
  },
});

const builtAssets = await readdir(path.join(out, 'assets'));

const fontUrl = (prefix) => {
  const match = builtAssets.find((file) => file.startsWith(`${prefix}-`) && /\.(?:ttf|woff2)$/.test(file));

  return match ? `/assets/${match}` : null;
};

const preloadFonts = {
  'geist-mono': [fontUrl('geist-mono-400'), fontUrl('geist-mono-500')].filter(Boolean),
  inter: [fontUrl('inter-roman')].filter(Boolean),
  literata: [fontUrl('literata-roman')].filter(Boolean),
  'source-serif': [fontUrl('source-serif-roman')].filter(Boolean),
  'jetbrains-mono': [fontUrl('jetbrains-mono-400')].filter(Boolean),
  'ibm-plex-mono': [fontUrl('ibm-plex-mono-400')].filter(Boolean),
  'roboto-mono': [fontUrl('roboto-mono-400')].filter(Boolean),
  'fira-code': [fontUrl('fira-code-400')].filter(Boolean),
};

const htmlPath = path.join(out, 'index.html');
const html = (await readFile(htmlPath, 'utf8')).replaceAll('__STILLTYPE_FONT_PRELOADS__', JSON.stringify(preloadFonts));

await writeFile(htmlPath, html);

for (const file of ['manifest.webmanifest', 'icons', 'src/fonts']) {
  await mkdir(path.dirname(path.join(out, file)), { recursive: true });
  await cp(path.join(root, file), path.join(out, file), { recursive: true });
}

async function filesIn(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });

  const groups = await Promise.all(entries.map(async (entry) => {
    const name = prefix + entry.name;

    return entry.isDirectory() ? filesIn(path.join(directory, entry.name), `${name}/`) : [name];
  }));

  return groups.flat().sort();
}

const files = await filesIn(out);
const hash = createHash('sha256');

for (const file of files) hash.update(file).update(await readFile(path.join(out, file)));

const version = `stilltype-shell-${hash.digest('hex').slice(0, 12)}`;

const shell = ['/', ...files.filter((file) => file !== 'index.html'
  && (!/\.(?:ttf|woff2|txt)$/.test(file) || /\/(?:inter|geist-mono)-/.test(file))).map((file) => `/${file}`)];

const fonts = files.filter((file) => /\.(?:ttf|woff2)$/.test(file)).map((file) => `/${file}`);

const workerSource = (await readFile(path.join(root, 'src/sw.ts'), 'utf8'))
  .replace('__VERSION__;', `${JSON.stringify(version)};`)
  .replace('__SHELL__;', `${JSON.stringify(shell)};`)
  .replace('__FONTS__;', `${JSON.stringify(fonts)};`);

const worker = (await transformWithOxc(workerSource, 'sw.ts', { target: 'es2022' })).code
  .replace(/\nexport \{\};?\s*$/, '\n');

await writeFile(path.join(out, 'sw.js'), worker);

await writeFile(path.join(out, '.serve-manifest.json'), JSON.stringify({
  version, files: [...files, 'sw.js'], shell, fonts,
}, null, 2));

console.log(`Built ${files.length + 1} files for ${version}`);
