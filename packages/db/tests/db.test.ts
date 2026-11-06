import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { abrirBancoNode } from '../src/adaptadores/node';
import { emTransacao, valor } from '../src/banco';
import { inserir } from '../src/gravar';
import { MIGRACOES } from '../src/migracoes.gerado';
import { aplicarMigracoes, VERSAO_ATUAL, versaoDoBanco } from '../src/migrar';
import { pacientes, sessoes } from '../src/schema';
import { UUID_V7, uuidv7 } from '../src/uuid';

const agora = '2026-10-20T00:00:00.000Z';
const novoPaciente = (codigo: string) => ({
  id: uuidv7(),
  criado_em: agora,
  atualizado_em: agora,
  codigo,
  nome: 'Paciente Sintético',
});

/** As migrações de `n` até a última (cada grupo que acrescenta uma não precisa mexer aqui). */
const desde = (n: number) => Array.from({ length: VERSAO_ATUAL - n + 1 }, (_, i) => n + i);

describe('migrações', () => {
  it('cria o schema completo num banco vazio e grava a versão', () => {
    const banco = abrirBancoNode();
    const r = aplicarMigracoes(banco);
    expect(r).toEqual({ de: 0, para: VERSAO_ATUAL, aplicadas: desde(1) });
    expect(versaoDoBanco(banco)).toBe(VERSAO_ATUAL);
    const tabelas = banco
      .all<{ name: string }>("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")
      .map((t) => t.name);
    expect(tabelas).toEqual(
      expect.arrayContaining([
        'pacientes',
        'sessoes',
        'legado_linhas',
        'importacoes_legado',
        'alteracoes',
        'schema_migrations',
        'versoes_formulario',
        'convenios',
        'questionarios',
        'aplicacoes_questionario',
        'pedidos_paciente',
        'diario_humor',
        'anexos_restritos',
        'conformidade_pacientes',
        'registros_apagados',
        'metas_terapeuticas',
        'progresso_metas',
        'aliancas_sessao',
        'horas_supervisao',
        'rede_contatos',
        'despesas',
        'formacoes',
      ]),
    );
    expect(valor(banco, 'PRAGMA integrity_check')).toBe('ok');
  });

  it('rodar de novo não muda nada', () => {
    const banco = abrirBancoNode();
    aplicarMigracoes(banco);
    expect(aplicarMigracoes(banco).aplicadas).toEqual([]);
    expect(valor(banco, 'SELECT count(*) FROM schema_migrations')).toBe(VERSAO_ATUAL);
  });

  it('formulários "(padrão PsiEasy)" passam a "(padrão Psixia)"; os renomeados ficam como estão', () => {
    const banco = abrirBancoNode();
    for (const m of MIGRACOES.slice(0, 7)) for (const c of m.comandos) banco.exec(c);
    banco.exec('PRAGMA user_version = 7');
    const nomes = [
      'Anamnese (padrão PsiEasy)',
      'Histórico médico e psicológico (padrão PsiEasy)',
      'Minha anamnese (padrão PsiEasy) revisada',
    ];
    for (const nome of nomes) {
      banco.run(
        'INSERT INTO modelos_formulario (id, criado_em, atualizado_em, nome, tipo, versao, padrao_psieasy) VALUES (?, ?, ?, ?, ?, 1, 1)',
        [uuidv7(), agora, agora, nome, 'anamnese'],
      );
    }
    expect(aplicarMigracoes(banco).aplicadas).toEqual(desde(8));
    expect(
      banco
        .all<{ nome: string }>('SELECT nome FROM modelos_formulario ORDER BY rowid')
        .map((l) => l.nome),
    ).toEqual([
      'Anamnese (padrão Psixia)',
      'Histórico médico e psicológico (padrão Psixia)',
      'Minha anamnese (padrão PsiEasy) revisada',
    ]);
  });

  it('banco de antes dos convênios sobe de versão sem perder paciente (tipo vazio = Particular)', () => {
    const banco = abrirBancoNode();
    for (const m of MIGRACOES.slice(0, 3)) for (const c of m.comandos) banco.exec(c);
    banco.exec('PRAGMA user_version = 3');
    banco.run(
      'INSERT INTO pacientes (id, criado_em, atualizado_em, codigo, nome) VALUES (?, ?, ?, ?, ?)',
      [uuidv7(), agora, agora, 'P000001', 'Paciente Sintético'],
    );
    expect(aplicarMigracoes(banco).aplicadas).toEqual(desde(4));
    expect(banco.all('SELECT nome, tipo, convenio_id FROM pacientes')).toEqual([
      { nome: 'Paciente Sintético', tipo: null, convenio_id: null },
    ]);
  });

  it('banco de antes da sessão online sobe sem mudar as sessões (vazio = presencial)', () => {
    const banco = abrirBancoNode();
    for (const m of MIGRACOES.slice(0, 5)) for (const c of m.comandos) banco.exec(c);
    banco.exec('PRAGMA user_version = 5');
    const p = uuidv7();
    banco.run(
      'INSERT INTO pacientes (id, criado_em, atualizado_em, codigo, nome) VALUES (?, ?, ?, ?, ?)',
      [p, agora, agora, 'P000001', 'Paciente Sintético'],
    );
    banco.run(
      "INSERT INTO sessoes (id, criado_em, atualizado_em, paciente_id, data) VALUES (?, ?, ?, ?, '2026-10-29')",
      [uuidv7(), agora, agora, p],
    );
    expect(aplicarMigracoes(banco).aplicadas).toEqual(desde(6));
    expect(banco.all('SELECT data, online, link_reuniao, convite_email FROM sessoes')).toEqual([
      { data: '2026-10-29', online: null, link_reuniao: null, convite_email: null },
    ]);
  });

  it('recusa banco de uma versão mais nova que o app', () => {
    const banco = abrirBancoNode();
    banco.exec(`PRAGMA user_version = ${VERSAO_ATUAL + 1}`);
    expect(() => aplicarMigracoes(banco)).toThrow(/mais nova/);
  });

  it('toda tabela que sincroniza tem id, criado_em, atualizado_em e excluido_em', () => {
    const banco = abrirBancoNode();
    aplicarMigracoes(banco);
    const locais = new Set(['alteracoes', 'alteracoes_fila', 'sync_local', 'schema_migrations']);
    const tabelas = banco
      .all<{ name: string }>(
        "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
      )
      .map((t) => t.name)
      .filter((t) => !locais.has(t));
    for (const t of tabelas) {
      const colunas = banco.all<{ name: string }>(`PRAGMA table_info(${t})`).map((c) => c.name);
      expect(colunas, t).toEqual(
        expect.arrayContaining(['id', 'criado_em', 'atualizado_em', 'excluido_em']),
      );
    }
  });
});

describe('regras do banco', () => {
  const banco = abrirBancoNode();
  aplicarMigracoes(banco);

  it('recusa sessão de paciente que não existe (chaves estrangeiras ligadas)', () => {
    expect(() =>
      inserir(banco, sessoes, {
        id: uuidv7(),
        criado_em: agora,
        atualizado_em: agora,
        paciente_id: uuidv7(),
      }),
    ).toThrow(/FOREIGN KEY/);
  });

  it('recusa status e presença fora da lista', () => {
    expect(() =>
      banco.run(
        "INSERT INTO pacientes (id, criado_em, atualizado_em, codigo, nome, status) VALUES ('x', ?, ?, 'P1', 'N', 'Ativo')",
        [agora, agora],
      ),
    ).toThrow(/CHECK/);
    const p = novoPaciente('P000001');
    inserir(banco, pacientes, p);
    expect(() =>
      banco.run(
        "INSERT INTO sessoes (id, criado_em, atualizado_em, paciente_id, presenca) VALUES ('s', ?, ?, ?, 'sim')",
        [agora, agora, p.id],
      ),
    ).toThrow(/CHECK/);
    expect(() =>
      banco.run(
        "INSERT INTO sessoes (id, criado_em, atualizado_em, paciente_id, paga) VALUES ('s', ?, ?, ?, 2)",
        [agora, agora, p.id],
      ),
    ).toThrow(/CHECK/);
  });

  it('transação desfaz tudo quando algo falha', () => {
    const antes = valor(banco, 'SELECT count(*) FROM pacientes');
    expect(() =>
      emTransacao(banco, () => {
        inserir(banco, pacientes, novoPaciente('P000100'));
        throw new Error('falha no meio');
      }),
    ).toThrow('falha no meio');
    expect(valor(banco, 'SELECT count(*) FROM pacientes')).toBe(antes);
  });

  it('grava booleano como 0/1 e lê de volta', () => {
    const p = { ...novoPaciente('P000200'), nascimento_confirmado: true };
    inserir(banco, pacientes, p);
    expect(valor(banco, 'SELECT nascimento_confirmado FROM pacientes WHERE id = ?', [p.id])).toBe(
      1,
    );
  });
});

describe('UUIDv7', () => {
  it('tem o formato da RFC 9562', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 2 ** 47 }), (ms) => UUID_V7.test(uuidv7(ms))));
  });

  it('sai em ordem de criação, mesmo no mesmo milissegundo', () => {
    const ids = Array.from({ length: 5000 }, () => uuidv7(1_792_000_000_000));
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('começa com a data e hora', () => {
    const ms = Date.UTC(2030, 0, 1);
    const id = uuidv7(ms);
    expect(Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16)).toBeGreaterThanOrEqual(ms);
  });
});

describe('transação dentro de transação', () => {
  it('a de dentro vira savepoint: falhou, só ela volta; a de fora decide o resto', () => {
    const banco = abrirBancoNode();
    aplicarMigracoes(banco);
    emTransacao(banco, () => {
      inserir(banco, pacientes, novoPaciente('P1'));
      expect(() =>
        emTransacao(banco, () => {
          inserir(banco, pacientes, novoPaciente('P2'));
          throw new Error('falhou');
        }),
      ).toThrow('falhou');
      emTransacao(banco, () => inserir(banco, pacientes, novoPaciente('P3')));
    });
    expect(
      banco
        .all<{ codigo: string }>('SELECT codigo FROM pacientes ORDER BY codigo')
        .map((p) => p.codigo),
    ).toEqual(['P1', 'P3']);
    expect(() =>
      emTransacao(banco, () => {
        emTransacao(banco, () => inserir(banco, pacientes, novoPaciente('P4')));
        throw new Error('fora');
      }),
    ).toThrow('fora');
    expect(valor(banco, 'SELECT count(*) FROM pacientes')).toBe(2);
  });
});
