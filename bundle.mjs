import { build } from 'esbuild';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(f, 'utf8');
const result = await build({
  loader: { '.mp3': 'dataurl', '.glsl': 'text', '.webp': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl' },
  entryPoints: ['source/report.js'],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  legalComments: 'inline',
  target: 'es2020',
});
const html = read('source/layout.html')
  .replace('/*CSS*/', () => read('source/style.css') + '\n' + read('source/usage.css') + '\n' + read('source/letter.css') + '\n' + read('source/polish.css'))
  .replace('/*JS*/', () => result.outputFiles[0].text.replaceAll('</script', '<\\/script'))
  .replace('<!--LICENSE-->', () => '<!-- Three.js\n' + read('node_modules/three/LICENSE') + '-->');
fs.writeFileSync('template.html', html.replace(/[ \t]+$/gm, ''));
