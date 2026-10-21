// Confere, sem rede, que os arquivos de vendor/ são os registrados em vendor/SHA256SUMS
// (gerado por scripts/vendorizar.mjs a partir do zip oficial com SHA-256 fixado).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const linhas = readFileSync(new URL('../vendor/SHA256SUMS', import.meta.url), 'utf8')
  .trim()
  .split('\n');
let erros = 0;
for (const linha of linhas) {
  const [soma, nome] = linha.split(/\s+/);
  const atual = createHash('sha256')
    .update(readFileSync(new URL(`../vendor/${nome}`, import.meta.url)))
    .digest('hex');
  if (atual !== soma) {
    console.error(`vendor/${nome} foi alterado (SHA-256 ${atual})`);
    erros++;
  }
}
if (erros) process.exit(1);
console.log(`vendor/ confere (${linhas.length} arquivos)`);
