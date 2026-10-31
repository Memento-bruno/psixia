// Grava o banco de EXEMPLO (100 pacientes inventados, formato do minhaclinica.db do app antigo) num
// arquivo, para importar no Psixia ou abrir no PsiEasy antigo. O app monta o mesmo banco sozinho em
// Configurações › Banco de dados › Carregar banco de exemplo.
// Uso: npx tsx scripts/gerar-banco-exemplo.ts [AAAA-MM-DD de hoje] [arquivo de saída]
import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { abrirBancoNode } from '@psieasy/db/node';
import { bancoDeExemplo, escreverBancoLegado } from '@psieasy/legacy-fixtures/exemplo';

const hoje = process.argv[2] ?? new Date().toISOString().slice(0, 10);
const caminho = process.argv[3] ?? 'bancos-teste/minhaclinica-exemplo.db';
const banco = bancoDeExemplo({ hoje });
mkdirSync(dirname(caminho), { recursive: true });
rmSync(caminho, { force: true });
const b = abrirBancoNode(caminho);
escreverBancoLegado(b, banco, 'v1.0.6.0');
b.close();
console.log(
  `${banco.pacientes.length} pacientes, ${banco.sessoes.length} sessões, ${banco.anamnese.length} anamneses, ${banco.historico_medico.length} históricos em ${caminho}`,
);
