const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const javascriptRoots = ['api', 'lib', 'scripts', 'test'];
const files = [];

function collect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) collect(fullPath);
    else if (entry.isFile() && (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) && fullPath !== __filename) files.push(fullPath);
  }
}

for (const name of javascriptRoots) {
  const directory = path.join(root, name);
  if (fs.existsSync(directory)) collect(directory);
}

for (const file of ['server.js', 'vexapay.js', 'public/conta.js']) {
  files.push(path.join(root, file));
}
for (const file of files) execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
for (const file of ['public/index.html', 'public/conta.js', 'database/schema.sql', 'vercel.json']) {
  if (!fs.existsSync(path.join(root, file))) throw new Error(`Arquivo necessário ausente: ${file}`);
}

JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
console.log(`Build verificado: ${files.length} arquivos JavaScript, sem conexão com o banco.`);
