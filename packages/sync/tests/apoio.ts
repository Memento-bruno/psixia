// Aparelhos simulados para os testes: cada um é um banco SQLite de verdade (node:sqlite) com o
// schema do app, os gatilhos de captura e a sincronização, todos usando a mesma nuvem em memória.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aplicarMigracoes, type Banco, emTransacao, identificador as q, uuidv7 } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import {
  baixarConsultorio,
  configurarAparelhoNovo,
  instalarCaptura,
  listarConflitos,
  PastaMemoria,
  Sincronizador,
  TABELAS_SYNC,
} from '../src';

export const ARGON2_RAPIDO = { ops: 1, mem: 8 * 1024 * 1024 };
const pasta = mkdtempSync(join(tmpdir(), 'psieasy-sync-'));
let n = 0;

export function exportar(banco: Banco): Uint8Array {
  const arquivo = join(pasta, `retrato-${++n}.db`);
  banco.exec(`VACUUM INTO '${arquivo}'`);
  const copia = abrirBancoNode(arquivo);
  copia.exec('DELETE FROM sync_local');
  copia.close();
  const bytes = new Uint8Array(readFileSync(arquivo));
  rmSync(arquivo);
  return bytes;
}

export type Aparelho = {
  nome: string;
  banco: Banco;
  sync: Sincronizador;
  relogio: { ms: number };
};

function montar(
  nome: string,
  banco: Banco,
  nuvem: PastaMemoria,
  relogio: { ms: number },
): Aparelho {
  aplicarMigracoes(banco);
  instalarCaptura(banco);
  const sync = new Sincronizador({
    banco,
    pasta: nuvem,
    exportarRetrato: () => exportar(banco),
    agora: () => relogio.ms,
    argon2: ARGON2_RAPIDO,
  });
  return { nome, banco, sync, relogio };
}

export function aparelhoVazio(nome: string, nuvem: PastaMemoria, relogio = { ms: Date.now() }) {
  return montar(nome, abrirBancoNode(), nuvem, relogio);
}

/** Aparelho novo que entra no consultório pela nuvem e pela senha (ou pela conta). */
export async function entrar(
  nome: string,
  nuvem: PastaMemoria,
  senha: string | { conta: true },
  relogio = { ms: Date.now() },
): Promise<Aparelho> {
  const e = await baixarConsultorio(nuvem, typeof senha === 'string' ? { senha } : senha);
  const arquivo = join(pasta, `aparelho-${++n}.db`);
  writeFileSync(arquivo, e.banco);
  const a = montar(nome, abrirBancoNode(arquivo), nuvem, relogio);
  configurarAparelhoNovo(a.banco, e, nome, () => relogio.ms);
  return a;
}

export const novaNuvem = () => new PastaMemoria();

// ─── O que o app faz, em SQL ──────────────────────────────────────────────────────────────

export function criarPaciente(a: Aparelho, nome: string, id = uuidv7()): string {
  const agora = new Date(a.relogio.ms).toISOString();
  a.banco.run(
    'INSERT INTO pacientes (id, criado_em, atualizado_em, codigo, nome) VALUES (?, ?, ?, ?, ?)',
    [id, agora, agora, 'P000001', nome],
  );
  return id;
}

export function editar(
  a: Aparelho,
  tabela: string,
  id: string,
  campo: string,
  v: string | number | null,
) {
  a.banco.run(`UPDATE ${q(tabela)} SET ${q(campo)} = ? WHERE id = ?`, [v, id]);
}

export function criarSessao(
  a: Aparelho,
  pacienteId: string,
  evolucao: string | null,
  id = uuidv7(),
) {
  const agora = new Date(a.relogio.ms).toISOString();
  a.banco.run(
    'INSERT INTO sessoes (id, criado_em, atualizado_em, paciente_id, data, evolucao) VALUES (?, ?, ?, ?, ?, ?)',
    [id, agora, agora, pacienteId, '2026-10-21', evolucao],
  );
  return id;
}

export function configurar(a: Aparelho, chave: string, v: unknown) {
  const agora = new Date(a.relogio.ms).toISOString();
  a.banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em`,
    [uuidv7(), agora, agora, chave, JSON.stringify(v)],
  );
}

export const ler = (a: Aparelho, tabela: string, id: string) =>
  a.banco.all(`SELECT * FROM ${q(tabela)} WHERE id = ?`, [id])[0];

/** Foto de tudo o que sincroniza, comparável entre aparelhos. */
export function foto(a: Aparelho) {
  const saida: Record<string, unknown> = {};
  for (const [tabela, regra] of Object.entries(TABELAS_SYNC)) {
    const linhas = a.banco.all(`SELECT * FROM ${q(tabela)}`).map((l) => {
      const c = { ...l };
      if (regra.chave) delete c.id;
      return JSON.stringify(c);
    });
    saida[tabela] = linhas.sort();
  }
  saida.conflitos = listarConflitos(a.banco)
    .map((c) => JSON.stringify(c))
    .sort();
  saida.registro = a.banco
    .all('SELECT hlc, valor, bases, substituida FROM alteracoes ORDER BY hlc')
    .map((l) => JSON.stringify(l));
  return saida;
}

export async function sincronizarTodos(lista: Aparelho[]) {
  for (const a of lista) await a.sync.sincronizar();
  for (const a of lista) await a.sync.sincronizar();
}

export { emTransacao };
