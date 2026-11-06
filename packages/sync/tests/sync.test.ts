import { SenhaErrada } from '@psixia/crypto';
import { prontoCaixa } from '@psixia/crypto/caixa';
import type { Banco, Linha, ValorSql } from '@psixia/db';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  carimbar,
  ErroSync,
  identidadeDoAparelho,
  listarConflitos,
  resolverConflito,
  Sincronizador,
  semCaptura,
} from '../src';
import {
  aparelhoVazio,
  configurar,
  criarPaciente,
  criarSessao,
  editar,
  emTransacao,
  entrar,
  exportar,
  foto,
  ler,
  novaNuvem,
  sincronizarTodos,
} from './apoio';

beforeAll(prontoCaixa);

const SENHA = 'senha de teste 123';

async function consultorioComDois() {
  const nuvem = novaNuvem();
  const pc = aparelhoVazio('PC', nuvem);
  const paciente = criarPaciente(pc, 'Paciente Sintético');
  const sessao = criarSessao(pc, paciente, 'Texto inicial');
  await pc.sync.criarConsultorio(SENHA, 'PC');
  const celular = await entrar('Celular', nuvem, SENHA);
  return { nuvem, pc, celular, paciente, sessao };
}

describe('captura pelos gatilhos', () => {
  it('registra cada campo gravado, junta gravações seguidas e ignora o que é só do aparelho', () => {
    const a = aparelhoVazio('PC', novaNuvem());
    const id = criarPaciente(a, 'Fulana');
    editar(a, 'pacientes', id, 'email', 'a@exemplo.com');
    editar(a, 'pacientes', id, 'email', 'b@exemplo.com');
    configurar(a, 'rascunho:sessao', { texto: 'meio escrito' });
    configurar(a, 'backup.ultimo', '2026-10-21');
    const n = carimbar(a.banco, 'aaaaaaaaaaaaaaaa');
    const campos = a.banco.all<{ campo: string; valor: string }>(
      "SELECT campo, valor FROM alteracoes WHERE tabela = 'pacientes' ORDER BY hlc",
    );
    expect(campos.find((c) => c.campo === 'email')?.valor).toBe('"b@exemplo.com"');
    expect(campos.filter((c) => c.campo === 'email')).toHaveLength(1);
    expect(a.banco.all("SELECT 1 FROM alteracoes WHERE tabela = 'configuracoes'")).toHaveLength(0);
    expect(n).toBe(campos.length);
    expect(a.banco.all('SELECT 1 FROM alteracoes_fila')).toHaveLength(0);
  });

  it('não registra nada dentro de semCaptura (importação, exemplo)', () => {
    const a = aparelhoVazio('PC', novaNuvem());
    emTransacao(a.banco, () => semCaptura(a.banco, () => criarPaciente(a, 'Importada')));
    criarPaciente(a, 'Depois');
    expect(a.banco.all('SELECT DISTINCT registro_id FROM alteracoes_fila')).toHaveLength(1);
  });
});

describe('PC e celular', () => {
  it('o celular entra com a senha e recebe o banco inteiro pelo retrato', async () => {
    const { pc, celular, paciente } = await consultorioComDois();
    expect(ler(celular, 'pacientes', paciente)?.nome).toBe('Paciente Sintético');
    expect(identidadeDoAparelho(celular.banco)?.id).not.toBe(identidadeDoAparelho(pc.banco)?.id);
    await sincronizarTodos([pc, celular]);
    expect(foto(pc)).toEqual(foto(celular));
    // Os dois aparelhos aparecem na lista dos dois.
    expect(pc.banco.all('SELECT nome FROM dispositivos ORDER BY nome')).toEqual([
      { nome: 'Celular' },
      { nome: 'PC' },
    ]);
  });

  it('senha errada não abre o consultório da nuvem', async () => {
    const { nuvem } = await consultorioComDois();
    await expect(entrar('Outro', nuvem, 'outra senha 456')).rejects.toBeInstanceOf(SenhaErrada);
  });

  it('não cria um segundo consultório na mesma conta', async () => {
    const { nuvem } = await consultorioComDois();
    const outro = aparelhoVazio('Notebook', nuvem);
    await expect(outro.sync.criarConsultorio(SENHA, 'Notebook')).rejects.toMatchObject({
      codigo: 'nuvem_ja_tem_consultorio',
    });
  });

  it('edições offline em campos diferentes se juntam; no texto clínico, as duas versões ficam', async () => {
    const { pc, celular, paciente, sessao } = await consultorioComDois();
    editar(pc, 'pacientes', paciente, 'celular', '(11) 90000-0000');
    editar(pc, 'sessoes', sessao, 'evolucao', 'Versão escrita no PC');
    editar(celular, 'pacientes', paciente, 'email', 'paciente@exemplo.com');
    editar(celular, 'sessoes', sessao, 'evolucao', 'Versão escrita no celular');
    await sincronizarTodos([pc, celular]);

    expect(foto(pc)).toEqual(foto(celular));
    expect(ler(celular, 'pacientes', paciente)).toMatchObject({
      celular: '(11) 90000-0000',
      email: 'paciente@exemplo.com',
    });
    const [conflito, ...outros] = listarConflitos(pc.banco);
    expect(outros).toHaveLength(0);
    expect(conflito).toMatchObject({ tabela: 'sessoes', registro: sessao, campo: 'evolucao' });
    expect(conflito?.versoes.map((v) => v.valor).sort()).toEqual([
      'Versão escrita no PC',
      'Versão escrita no celular',
    ]);
    // A tela mostra a mais recente; a outra continua guardada.
    expect(ler(pc, 'sessoes', sessao)?.evolucao).toBe(conflito?.versoes[0]?.valor);

    // A psicóloga escreve a versão final no celular: o conflito some nos dois.
    const eu = identidadeDoAparelho(celular.banco)?.id as string;
    resolverConflito(celular.banco, eu, conflito as never, 'Versão final juntando as duas');
    await sincronizarTodos([pc, celular]);
    expect(listarConflitos(pc.banco)).toEqual([]);
    expect(listarConflitos(celular.banco)).toEqual([]);
    expect(ler(pc, 'sessoes', sessao)?.evolucao).toBe('Versão final juntando as duas');
    expect(foto(pc)).toEqual(foto(celular));
  });

  it('resolver ficando com uma das versões, igual à da tela, também tira o conflito', async () => {
    const { pc, celular, sessao } = await consultorioComDois();
    editar(pc, 'sessoes', sessao, 'evolucao', 'A');
    editar(celular, 'sessoes', sessao, 'evolucao', 'B');
    await sincronizarTodos([pc, celular]);
    const c = listarConflitos(pc.banco)[0];
    const naTela = ler(pc, 'sessoes', sessao)?.evolucao as string;
    resolverConflito(pc.banco, identidadeDoAparelho(pc.banco)?.id as string, c as never, naTela);
    await sincronizarTodos([pc, celular]);
    expect(listarConflitos(celular.banco)).toEqual([]);
  });

  it('edição em sequência (um viu a do outro) não é conflito', async () => {
    const { pc, celular, sessao } = await consultorioComDois();
    editar(pc, 'sessoes', sessao, 'evolucao', 'Primeira');
    await sincronizarTodos([pc, celular]);
    editar(celular, 'sessoes', sessao, 'evolucao', 'Segunda, depois de ler a primeira');
    await sincronizarTodos([pc, celular]);
    expect(listarConflitos(pc.banco)).toEqual([]);
    expect(ler(pc, 'sessoes', sessao)?.evolucao).toBe('Segunda, depois de ler a primeira');
  });

  it('celular com o relógio 2 horas atrasado: quem editou depois de ver continua vencendo', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem, { ms: Date.parse('2026-10-21T15:00:00Z') });
    const paciente = criarPaciente(pc, 'Paciente Sintético');
    await pc.sync.criarConsultorio(SENHA, 'PC');
    const celular = await entrar('Celular', nuvem, SENHA, {
      ms: Date.parse('2026-10-21T13:00:00Z'),
    });
    editar(pc, 'pacientes', paciente, 'email', 'do-pc@exemplo.com');
    await sincronizarTodos([pc, celular]);
    celular.relogio.ms += 60_000;
    editar(celular, 'pacientes', paciente, 'email', 'do-celular-depois@exemplo.com');
    await sincronizarTodos([pc, celular]);
    expect(ler(pc, 'pacientes', paciente)?.email).toBe('do-celular-depois@exemplo.com');
  });

  it('configuração criada nos dois aparelhos offline vira uma só (pela chave, não pelo id)', async () => {
    const { pc, celular } = await consultorioComDois();
    configurar(pc, 'nuvem.palavras_ignoradas', ['pc']);
    celular.relogio.ms += 1000;
    configurar(celular, 'nuvem.palavras_ignoradas', ['celular']);
    await sincronizarTodos([pc, celular]);
    const valores = (a: typeof pc) =>
      a.banco.all("SELECT valor FROM configuracoes WHERE chave = 'nuvem.palavras_ignoradas'");
    expect(valores(pc)).toEqual([{ valor: '["celular"]' }]);
    expect(valores(celular)).toEqual(valores(pc));
  });

  it('lixeira e restauração sincronizam como qualquer campo', async () => {
    const { pc, celular, paciente } = await consultorioComDois();
    editar(celular, 'pacientes', paciente, 'excluido_em', '2026-10-21T16:00:00.000Z');
    await sincronizarTodos([pc, celular]);
    expect(ler(pc, 'pacientes', paciente)?.excluido_em).toBe('2026-10-21T16:00:00.000Z');
    editar(pc, 'pacientes', paciente, 'excluido_em', null);
    await sincronizarTodos([pc, celular]);
    expect(ler(celular, 'pacientes', paciente)?.excluido_em).toBeNull();
  });
});

describe('a nuvem só vê bytes cifrados', () => {
  it('nenhum nome, texto clínico ou e-mail aparece nos arquivos da nuvem', async () => {
    const { nuvem, pc, celular, paciente, sessao } = await consultorioComDois();
    editar(pc, 'pacientes', paciente, 'email', 'segredo@exemplo.com');
    editar(celular, 'sessoes', sessao, 'evolucao', 'Relato clínico confidencial');
    await sincronizarTodos([pc, celular]);
    const tudo = [...nuvem.arquivos.values()]
      .map((b) => Buffer.from(b).toString('latin1'))
      .join('');
    for (const segredo of [
      'Paciente Sintético',
      'segredo@exemplo.com',
      'Relato clínico',
      'Texto inicial',
    ]) {
      expect(tudo).not.toContain(segredo);
      expect(tudo).not.toContain(Buffer.from(segredo).toString('latin1'));
    }
  });

  it('pacote adulterado na nuvem é recusado e nada dele entra', async () => {
    const { nuvem, pc, celular, paciente } = await consultorioComDois();
    editar(pc, 'pacientes', paciente, 'email', 'verdadeiro@exemplo.com');
    await pc.sync.sincronizar();
    const [caminho, bytes] = [...nuvem.arquivos].find(([c]) => c.startsWith('v1/alteracoes/')) as [
      string,
      Uint8Array,
    ];
    const adulterado = bytes.slice();
    adulterado[adulterado.length - 5] = (adulterado[adulterado.length - 5] as number) ^ 1;
    nuvem.arquivos.set(caminho, adulterado);
    const r = await celular.sync.sincronizar();
    expect(r.recusados).toEqual([caminho]);
    expect(ler(celular, 'pacientes', paciente)?.email).toBeNull();
  });

  it('pacote trocado de lugar (renomeado) é recusado', async () => {
    const { nuvem, pc, celular, paciente } = await consultorioComDois();
    editar(pc, 'pacientes', paciente, 'email', 'um@exemplo.com');
    await pc.sync.sincronizar();
    editar(pc, 'pacientes', paciente, 'email', 'dois@exemplo.com');
    await pc.sync.sincronizar();
    const pacotes = [...nuvem.arquivos.keys()].filter((c) => c.startsWith('v1/alteracoes/')).sort();
    const [p1, p2] = pacotes as [string, string];
    const b1 = nuvem.arquivos.get(p1) as Uint8Array;
    nuvem.arquivos.set(p1, nuvem.arquivos.get(p2) as Uint8Array);
    nuvem.arquivos.set(p2, b1);
    const r = await celular.sync.sincronizar();
    expect(r.recusados).toEqual([p1]);
    expect(ler(celular, 'pacientes', paciente)?.email).toBeNull();
  });
});

describe('conexão que cai no meio', () => {
  it('um envio que falhou vai de novo na próxima rodada, sem perder nem duplicar', async () => {
    const { nuvem, pc, celular, paciente } = await consultorioComDois();
    editar(pc, 'pacientes', paciente, 'email', 'depois-da-queda@exemplo.com');
    nuvem.falhar = (op) => op === 'gravar';
    await expect(pc.sync.sincronizar()).rejects.toThrow('Falha simulada');
    nuvem.falhar = null;
    await sincronizarTodos([pc, celular]);
    expect(ler(celular, 'pacientes', paciente)?.email).toBe('depois-da-queda@exemplo.com');
    expect(foto(pc)).toEqual(foto(celular));
  });

  it('gravação no meio de uma rodada: pedir de novo faz mais uma rodada, e ela vai', async () => {
    const { nuvem, pc, celular } = await consultorioComDois();
    // A rodada do PC para na leitura da nuvem (internet lenta), já depois da fase de envio.
    let soltar = () => {};
    let parou = () => {};
    const parada = new Promise<void>((ok) => {
      parou = ok;
    });
    const listar = nuvem.listar.bind(nuvem);
    let segurar = true;
    nuvem.listar = async (prefixo) => {
      if (segurar && prefixo === 'v1/alteracoes/') {
        segurar = false;
        parou();
        await new Promise<void>((ok) => {
          soltar = ok;
        });
      }
      return listar(prefixo);
    };
    const primeira = pc.sync.sincronizar();
    await parada;
    const nova = criarPaciente(pc, 'Gravada No Meio');
    // O "manda ao sair" do app pede uma rodada enquanto a outra não terminou.
    const aoSair = pc.sync.sincronizar();
    soltar();
    await primeira;
    await aoSair;
    expect(pc.sync.pendentes()).toBe(0);
    await celular.sync.sincronizar();
    expect(ler(celular, 'pacientes', nova)?.nome).toBe('Gravada No Meio');
  });

  it('recepção grande que cai no meio: o que já entrou fica, e a próxima rodada continua dali', async () => {
    const { nuvem, pc, celular } = await consultorioComDois();
    // Uns 14 mil campos: três pacotes de 5 mil (como a primeira rodada depois de importar).
    emTransacao(pc.banco, () => {
      for (let i = 0; i < 2000; i++) criarPaciente(pc, `Paciente ${i}`);
    });
    expect((await pc.sync.sincronizar()).enviadas).toBeGreaterThan(10_000);
    const pacotes = [...nuvem.arquivos.keys()].filter((c) => c.startsWith('v1/alteracoes/'));
    const ultimo = pacotes.sort().at(-1) as string;
    nuvem.falhar = (op, caminho) => op === 'ler' && caminho === ultimo;
    await expect(celular.sync.sincronizar()).rejects.toThrow('Falha simulada');
    const contar = () =>
      Number(celular.banco.all<{ n: number }>('SELECT count(*) AS n FROM pacientes')[0]?.n);
    const antes = contar();
    expect(antes).toBeGreaterThan(1);
    nuvem.falhar = null;
    const lidos: string[] = [];
    const ler = nuvem.ler.bind(nuvem);
    nuvem.ler = (a) => {
      lidos.push(a.caminho);
      return ler(a);
    };
    await celular.sync.sincronizar();
    expect(lidos).toEqual([ultimo]);
    expect(contar()).toBe(2001);
    await sincronizarTodos([pc, celular]);
    expect(foto(celular)).toEqual(foto(pc));
  }, 60_000);

  it('envio em pacotes: as pendentes saem do índice em ordem e cada pacote marca só as dele', async () => {
    const { nuvem, pc } = await consultorioComDois();
    criarPaciente(pc, 'Mais uma');
    const planos: string[] = [];
    const espiar = (sql: string, p?: readonly ValorSql[]) => {
      if (/alteracoes/.test(sql) && /enviada_em IS NULL/.test(sql))
        planos.push(
          ...pc.banco
            .all<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, p)
            .map((l) => `${sql.trim().slice(0, 6)}: ${l.detail}`),
        );
    };
    const espiao: Banco = {
      exec: (sql) => pc.banco.exec(sql),
      run: (sql, p) => {
        espiar(sql, p);
        pc.banco.run(sql, p);
      },
      close: () => pc.banco.close(),
      all: <T extends Linha>(sql: string, p?: readonly ValorSql[]) => {
        espiar(sql, p);
        return pc.banco.all<T>(sql, p);
      },
    };
    const sync = new Sincronizador({
      banco: espiao,
      pasta: nuvem,
      exportarRetrato: () => exportar(pc.banco),
    });
    expect(await sync.enviar()).toBeGreaterThan(0);
    const lote = planos.filter((p) => p.startsWith('SELECT') && /LIMIT|TEMP|SEARCH|SCAN/.test(p));
    const marcar = planos.filter((p) => p.startsWith('UPDATE'));
    expect(lote.join(' | ')).toMatch(/alteracoes_pendentes/);
    expect(lote.join(' | ')).not.toMatch(/TEMP B-TREE/);
    // Só as linhas do pacote, pelo índice (não todas as pendentes de novo).
    expect(marcar.join(' | ')).toMatch(/alteracoes_pendentes .*rowid</);
  }, 60_000);

  it('aparelho sem sincronização ligada recebe um erro claro', async () => {
    const a = aparelhoVazio('PC', novaNuvem());
    await expect(a.sync.sincronizar()).rejects.toBeInstanceOf(ErroSync);
  });
});
