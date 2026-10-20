import { defineConfig } from 'drizzle-kit';

// Só gera o SQL das migrações a partir de src/schema.ts; quem aplica é src/migrar.ts.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/schema.ts',
  out: './drizzle',
});
