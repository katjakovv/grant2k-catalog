const fs = require('node:fs');
const path = require('node:path');
const { minify } = require('csso');
const { transform } = require('lightningcss');

const assets = path.resolve(__dirname, '../assets');
const sections = [
  'base', 'layout', 'buttons', 'header', 'hero', 'applications', 'benefits',
  'catalog', 'how', 'faq', 'reviews', 'objects', 'buy', 'footer', 'dialogs',
  'quiz', 'wholesale', 'cookies',
];
const read = (file) => fs.readFileSync(path.join(assets, file), 'utf8');
const landing = sections.map((name) => read('css/' + name + '.css')).join('\n');
const source = [read('tokens.css'), '@layer landing, published;',
  '@layer landing {', landing, '}', read('wholesale/form.css'), read('css/close-button.css'),
  read('css/primary-action.css')].join('\n');
// Embed the two SVG masks so WebKit can paint them when index.html is opened from disk.
const withMasks = source.replace(/url\("icons\/(arrow|chevron)\.svg"\)/g, (_, name) => {
  const svg = read('icons/' + name + '.svg');
  return 'url("data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') + '")';
});
const consolidated = minify(withMasks).css;
const { code } = transform({ filename: 'site.css', code: Buffer.from(consolidated), minify: true });
fs.writeFileSync(path.join(assets, 'site.css'), code);
console.log('assets/site.css — ' + code.length + ' байт');
