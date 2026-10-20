// Gera os bancos INVENTADOS usados no teste da página (pasta bancos-teste/, fora do git).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { abrirBancoNode } from '@psieasy/db/node';
import { bancoLegadoPadrao, escreverBancoLegado } from '@psieasy/legacy-fixtures';

const pasta = 'bancos-teste';
mkdirSync(pasta, { recursive: true });
for (const [nome, variante] of [
  ['minhaclinica.db', 'v1.0.6.0'],
  ['antigo.db', 'antigo'],
] as const) {
  const caminho = `${pasta}/${nome}`;
  rmSync(caminho, { force: true });
  const b = abrirBancoNode(caminho);
  escreverBancoLegado(b, bancoLegadoPadrao(variante), variante);
  b.close();
}
writeFileSync(`${pasta}/nao-e-banco.db`, 'isto não é um banco SQLite\n'.repeat(100));
console.log(`bancos de teste em ${pasta}/`);
