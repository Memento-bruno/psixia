// Gera um minhaclinica.db INVENTADO para o teste de importação (pasta bancos-teste/, fora do git).
import { mkdirSync, rmSync } from 'node:fs';
import { abrirBancoNode } from '@psieasy/db/node';
import { bancoLegadoPadrao, escreverBancoLegado } from '@psieasy/legacy-fixtures';

const caminho = 'bancos-teste/minhaclinica.db';
mkdirSync('bancos-teste', { recursive: true });
rmSync(caminho, { force: true });
const b = abrirBancoNode(caminho);
escreverBancoLegado(b, bancoLegadoPadrao('v1.0.6.0', 60), 'v1.0.6.0');
b.close();
console.log(`banco de teste em ${caminho}`);
