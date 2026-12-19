// Assemble a single self-contained, sandboxed document for the protected response.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const read = name => readFileSync(new URL('./app/' + name, import.meta.url),'utf8');

export function buildPreview() {
  const scripts = ['core.mjs','return-paths.mjs','preview.mjs'].map(name =>
    read(name).replace(/^import .*;$/gm, '').replace(/^export /gm, '')
  ).join('\n');
  const bank = JSON.parse(read('pairs.json'));
  if (bank.length !== 50 || /<\/script/i.test(scripts)) throw Error('Invalid preview input');
  const data = JSON.stringify(bank).replaceAll('<','\\u003c');
  return read('index.html')
    .replace('<link rel="stylesheet" href="./style.css">', () => '<style>'+read('style.css')+'</style>')
    .replace('<script type="module" src="./preview.mjs"></script>', () =>
      '<script id="study-bank" type="application/json">'+data+'</script>\n<script type="module">'+scripts+'</script>');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const page = JSON.stringify(buildPreview());
  writeFileSync(new URL('./bundle.generated.mjs',import.meta.url),
    "import {authorize} from './gate.mjs';\nconst page = "+page+";\nexport default {fetch: (request,env) => authorize(request,env,page)};\n");
}
