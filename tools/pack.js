/* Produce one offline document without transpiling, bundling services or npm. */
'use strict';
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const read = file => readFileSync(join(root, file), 'utf8');

function pack() {
  const icon = Buffer.from(read('mark.svg')).toString('base64');
  const scripts = [];
  const html = read('index.html')
    .replaceAll('"mark.svg"', '"data:image/svg+xml;base64,' + icon + '"')
    .replace('<link rel="stylesheet" href="style.css">', () => '<style>\n' + read('style.css') + '</style>')
    .replace(/<script src="([a-z]+\.js)" defer><\/script>/g, (_, src) => {
      const code = read(src);
      if (/<\/script/i.test(code)) throw Error('Unsafe closing tag in ' + src);
      scripts.push('<script>\n' + code + '</script>');
      return '';
    });
  if (!scripts.length || !html.includes('</body>')) throw Error('Expected a page with scripts');
  // Defer is ignored on inline scripts. Append them after the UI in source order.
  return html.replace('</body>', () => scripts.join('\n') + '\n</body>');
}
if (require.main === module) {
  const dir = join(root, 'dist');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Chimefall.html'), pack());
  console.log('Packed dist/Chimefall.html');
}
module.exports = { pack };
