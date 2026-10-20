// Copia as migrações SQL geradas pelo drizzle-kit (drizzle/) para src/migracoes.gerado.ts, para que o
// mesmo código aplique as migrações no navegador, no Windows e nos testes, sem ler arquivos do disco.
// Uso: pnpm --filter @psieasy/db db:gerar
import { readFileSync, writeFileSync } from 'node:fs';

const diario = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8'));
const migracoes = diario.entries.map((e) => ({
  versao: e.idx + 1,
  nome: e.tag,
  comandos: readFileSync(`drizzle/${e.tag}.sql`, 'utf8')
    .split('--> statement-breakpoint')
    .map((c) => c.trim())
    .filter(Boolean),
}));

writeFileSync(
  'src/migracoes.gerado.ts',
  `// Gerado por scripts/embutir-migracoes.mjs a partir de drizzle/. Não editar à mão.
export const MIGRACOES: readonly { versao: number; nome: string; comandos: readonly string[] }[] = ${JSON.stringify(migracoes, null, 2)};
`,
);
console.log(`${migracoes.length} migração(ões) embutida(s) em src/migracoes.gerado.ts`);
