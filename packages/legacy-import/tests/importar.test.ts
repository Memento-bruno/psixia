import { valor } from '@psixia/db';
import { abrirBancoNode, abrirCopiaNode } from '@psixia/db/node';
import {
  type BancoLegado,
  bancoLegadoPadrao,
  escreverBancoLegado,
  VARIANTES,
} from '@psixia/legacy-fixtures';
import { describe, expect, it } from 'vitest';
import {
  conferirCabecalho,
  ErroImportacao,
  formatarRelatorio,
  importarLegado,
  inspecionar,
  previaImportacao,
  TABELA_SEM_CADASTRO,
  verificarBytes,
} from '../src';
import { conferir } from '../src/conferir';
import { hashDe, importar, legado, novo } from './ajuda';

const vazio = (): BancoLegado => ({
  pacientes: [],
  sessoes: [],
  historico_medico: [],
  anamnese: [],
  eventos: [],
  recibos: [],
  profissional_cadastrado: [],
});

describe('banco de exemplo inventado (formatos do banco real)', () => {
  for (const variante of VARIANTES) {
    it(`variante ${variante}: importa e a conferência bate 100%`, () => {
      const dados = bancoLegadoPadrao(variante);
      const { relatorio, destino } = importar(legado(dados, variante));
      const falhas = relatorio.conferencia.verificacoes.filter((v) => !v.ok);
      expect(falhas).toEqual([]);
      expect(relatorio.conferencia.pacientesComDiferenca).toEqual([]);
      expect(relatorio.conferencia.ok).toBe(true);
      expect(valor(destino, 'PRAGMA foreign_key_check')).toBeUndefined();
      expect(valor(destino, 'PRAGMA integrity_check')).toBe('ok');
    });
  }

  it('relata os valores que precisaram de interpretação', () => {
    const { relatorio } = importar(legado(bancoLegadoPadrao()));
    expect(relatorio.versaoDetectada).toBe('1.0.6.0');
    for (const tipo of [
      'nascimento_padrao_01_01_2000',
      'valor_em_texto',
      'hora_intervalo',
      'hora_fora_do_padrao',
      'hora_invalida',
      'cpf_repetido',
      'paciente_sem_cadastro',
    ]) {
      expect(relatorio.resumoAvisos[tipo], tipo).toBeGreaterThan(0);
    }
    expect(relatorio.pacientesSemCadastro).toContain('P999999');
  });

  it('relatório não carrega nome nem texto clínico', () => {
    const dados = bancoLegadoPadrao();
    const { relatorio } = importar(legado(dados));
    const json = JSON.stringify(relatorio);
    for (const p of dados.pacientes) expect(json).not.toContain(String(p.nome));
    expect(json).not.toContain('Evolução inventada');
  });

  it('variante antiga e com colunas extras são reconhecidas como diferentes', () => {
    const antigo = importar(legado(bancoLegadoPadrao('antigo'), 'antigo')).relatorio;
    expect(antigo.versaoDetectada).toBe('diferente da 1.0.6.0');
    expect(antigo.inspecao.colunasFaltando.pacientes).toEqual([
      'formacao',
      'nome_contato_emergencia',
      'status',
    ]);
    const extras = importar(
      legado(bancoLegadoPadrao('colunas-extras'), 'colunas-extras'),
    ).relatorio;
    expect(extras.inspecao.colunasExtras.pacientes).toEqual(['apelido']);
    expect(extras.inspecao.tabelasExtras).toEqual(['notas']);
    expect(extras.linhasLidas.notas).toBe(2);
  });
});

describe('regras da importação', () => {
  const um = (): BancoLegado => ({
    ...vazio(),
    pacientes: [
      {
        id: 'P000001',
        nome: 'Pessoa Inventada',
        data_nascimento: '01/01/2000',
        cpf: '529.982.247-25',
        celular: '(31) 98888-7777',
        contato_emergencia: '() -',
        nome_contato_emergencia: '',
        valor: 150,
        data_cadastro: '02/01/2024',
        status: 'Recebeu Alta',
      },
    ],
    sessoes: [
      {
        id: 7,
        paciente_id: 'P000001',
        data: '03/01/2024',
        hora: '07h-08h',
        objetivo: 'Objetivo',
        descricao: 'Linha 1\nLinha 2',
        observacoes: '',
        paga: 1,
        valor: '150,00',
        presenca: 0,
      },
    ],
    historico_medico: [
      {
        id: 1,
        id_paciente: 'P000001',
        toma_medicacao: 1,
        deficiente: 0,
        medicamentos: 'x',
        sintomas: '',
      },
    ],
    anamnese: [
      { id: 'a-1', paciente_id: 'P000001', plano_terapia: 'Plano', data_criacao: '04/01/2024' },
    ],
  });

  it('converte cada campo para o formato novo', () => {
    const { destino } = importar(legado(um()));
    const p = destino.all('SELECT * FROM pacientes')[0]!;
    expect(p).toMatchObject({
      codigo: 'P000001',
      nascimento: '2000-01-01',
      nascimento_confirmado: 0,
      cpf: '52998224725',
      celular: '(31) 98888-7777',
      celular_e164: '+5531988887777',
      valor_sessao_centavos: 15000,
      cadastrado_em: '2024-01-02',
      status: 'alta',
    });
    expect(valor(destino, 'SELECT count(*) FROM contatos_emergencia')).toBe(0);
    const s = destino.all('SELECT * FROM sessoes')[0]!;
    expect(s).toMatchObject({
      legado_id: 7,
      paciente_id: p.id,
      data: '2024-01-03',
      hora_inicio: '07:00',
      duracao_min: 60,
      evolucao: 'Linha 1\nLinha 2',
      observacoes: null,
      paga: 1,
      valor_centavos: 15000,
      presenca: 'falta',
    });
    const respostas = destino.all<{
      chave_legado: string;
      valor_texto: string;
      valor_bool: number;
    }>(
      `SELECT c.chave_legado, v.valor_texto, v.valor_bool FROM valores_resposta v
       JOIN campos_formulario c ON c.id = v.campo_id ORDER BY c.chave_legado`,
    );
    expect(respostas).toEqual([
      { chave_legado: 'deficiente', valor_texto: null, valor_bool: 0 },
      { chave_legado: 'medicamentos', valor_texto: 'x', valor_bool: null },
      { chave_legado: 'plano_terapia', valor_texto: 'Plano', valor_bool: null },
      { chave_legado: 'toma_medicacao', valor_texto: null, valor_bool: 1 },
    ]);
    expect(
      valor(destino, "SELECT preenchido_em FROM respostas_formulario WHERE legado_id = 'a-1'"),
    ).toBe('2024-01-04');
  });

  it('guarda cada linha original em legado_linhas, ligada ao registro novo', () => {
    const { destino } = importar(legado(um()));
    const linha = destino.all<{ linha_json: string; registro_tabela: string }>(
      "SELECT linha_json, registro_tabela FROM legado_linhas WHERE tabela = 'sessoes'",
    )[0]!;
    expect(linha.registro_tabela).toBe('sessoes');
    expect(JSON.parse(linha.linha_json)).toMatchObject({ hora: '07h-08h', valor: '150,00' });
  });

  it('versão desconhecida: coluna a mais (ALTER TABLE) chega guardada e entra no relatório', () => {
    // Simula uma versão publicada que tivesse acrescentado colunas e depois deixado de usá-las.
    const origem = legado(um());
    origem.exec('ALTER TABLE pacientes ADD COLUMN convenio TEXT');
    origem.exec('ALTER TABLE sessoes ADD COLUMN sala INTEGER');
    origem.exec("UPDATE pacientes SET convenio = 'Plano Inventado'");
    origem.exec('UPDATE sessoes SET sala = 3');
    const { relatorio, destino } = importar(origem);
    expect(relatorio.conferencia.ok).toBe(true);
    expect(relatorio.versaoDetectada).toBe('diferente da 1.0.6.0');
    expect(relatorio.inspecao.colunasExtras).toEqual({
      pacientes: ['convenio'],
      sessoes: ['sala'],
    });
    const json = (tabela: string) =>
      JSON.parse(
        String(valor(destino, 'SELECT linha_json FROM legado_linhas WHERE tabela = ?', [tabela])),
      );
    expect(json('pacientes')).toMatchObject({ convenio: 'Plano Inventado' });
    expect(json('sessoes')).toMatchObject({ sala: 3 });
  });

  it('cria os modelos padrão com 23 + 14 perguntas, alertas e campo sensível', () => {
    const { destino } = importar(legado(um()));
    expect(
      destino.all(
        'SELECT m.tipo, count(*) AS n FROM campos_formulario c JOIN modelos_formulario m ON m.id = c.modelo_id GROUP BY m.tipo ORDER BY m.tipo',
      ),
    ).toEqual([
      { tipo: 'anamnese', n: 23 },
      { tipo: 'historico', n: 14 },
    ]);
    expect(
      destino.all(
        'SELECT chave_legado, alerta FROM campos_formulario WHERE alerta IS NOT NULL ORDER BY chave_legado',
      ),
    ).toEqual([
      { chave_legado: 'deficiente', alerta: '♿' },
      { chave_legado: 'doencas_cronicas', alerta: '❤️‍🩹' },
      { chave_legado: 'toma_medicacao', alerta: '💊' },
    ]);
    expect(
      valor(
        destino,
        "SELECT sensivel FROM campos_formulario WHERE chave_legado = 'comportamentos_risco'",
      ),
    ).toBe(1);
    const ordem = destino
      .all<{ chave_legado: string }>(
        `SELECT c.chave_legado FROM campos_formulario c JOIN secoes_formulario s ON s.id = c.secao_id
         JOIN modelos_formulario m ON m.id = c.modelo_id WHERE m.tipo = 'anamnese' ORDER BY s.ordem, c.ordem`,
      )
      .map((c) => c.chave_legado);
    expect(ordem[0]).toBe('plano_terapia');
    expect(ordem.at(-1)).toBe('avaliacao_objetivos');
  });

  it('importar o mesmo arquivo duas vezes não duplica nada', () => {
    const origem = legado(bancoLegadoPadrao());
    const destino = novo();
    const primeira = importarLegado(origem, destino, { arquivoHash: hashDe('a') });
    const contagem = () =>
      [
        'pacientes',
        'sessoes',
        'respostas_formulario',
        'valores_resposta',
        'legado_linhas',
        'campos_formulario',
      ].map((t) => valor(destino, `SELECT count(*) FROM ${t}`));
    const antes = contagem();
    const segunda = importarLegado(origem, destino, { arquivoHash: hashDe('a') });
    expect(segunda.situacao).toBe('ja_importado');
    expect(segunda.importacaoId).toBe(primeira.importacaoId);
    expect(contagem()).toEqual(antes);
  });

  it('outro arquivo por cima é recusado; com "refazer" troca sem duplicar', () => {
    const destino = novo();
    importarLegado(legado(bancoLegadoPadrao()), destino, { arquivoHash: hashDe('a') });
    const outro = legado(um());
    expect(() => importarLegado(outro, destino, { arquivoHash: hashDe('b') })).toThrow(
      ErroImportacao,
    );
    const r = importarLegado(outro, destino, { arquivoHash: hashDe('b'), refazer: true });
    expect(r.relatorio.conferencia.ok).toBe(true);
    expect(valor(destino, 'SELECT count(*) FROM pacientes')).toBe(1);
    expect(valor(destino, 'SELECT count(*) FROM sessoes')).toBe(1);
    expect(valor(destino, 'SELECT count(*) FROM modelos_formulario')).toBe(2);
    expect(
      valor(destino, 'SELECT count(*) FROM importacoes_legado WHERE excluido_em IS NULL'),
    ).toBe(1);
    expect(valor(destino, 'PRAGMA foreign_key_check')).toBeUndefined();
  });

  it('sessão de paciente inexistente ganha um paciente "sem cadastro", sem perder a sessão', () => {
    const dados = {
      ...vazio(),
      sessoes: [{ id: 1, paciente_id: 'P000042', valor: 100, data: '01/02/2024' }],
    };
    const { destino, relatorio } = importar(legado(dados));
    expect(relatorio.conferencia.ok).toBe(true);
    expect(relatorio.pacientesSemCadastro).toEqual(['P000042']);
    expect(valor(destino, "SELECT status FROM pacientes WHERE codigo = 'P000042'")).toBe('inativo');
    expect(
      valor(destino, 'SELECT count(*) FROM legado_linhas WHERE tabela = ?', [TABELA_SEM_CADASTRO]),
    ).toBe(1);
  });

  it('qualquer erro no meio desfaz a importação inteira', () => {
    const destino = novo();
    // Um gatilho que falha no meio simula um erro inesperado durante a gravação.
    destino.exec(
      "CREATE TRIGGER falha BEFORE INSERT ON sessoes WHEN NEW.legado_id = 7 BEGIN SELECT RAISE(ABORT, 'falha simulada'); END",
    );
    expect(() => importarLegado(legado(um()), destino, { arquivoHash: hashDe('x') })).toThrow(
      'falha simulada',
    );
    for (const t of [
      'pacientes',
      'sessoes',
      'legado_linhas',
      'importacoes_legado',
      'modelos_formulario',
    ]) {
      expect(valor(destino, `SELECT count(*) FROM ${t}`), t).toBe(0);
    }
  });

  it('banco antigo nunca é alterado', () => {
    const origem = legado(bancoLegadoPadrao());
    const foto = () =>
      origem
        .all('SELECT name, sql FROM sqlite_schema')
        .concat(origem.all('SELECT count(*) AS n FROM sessoes'));
    const antes = JSON.stringify(foto());
    importar(origem);
    expect(JSON.stringify(foto())).toBe(antes);
  });

  it('importa logo, assinatura, tema e palavras ignoradas', () => {
    const logo = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const { destino } = importar(legado(um()), novo(), {
      extras: {
        configJson: '{"tema": "escuro"}',
        palavrasBolha: 'paciente\r\nsessão\n\n',
        logo,
        assinatura: new Uint8Array([9]),
      },
    });
    expect(valor(destino, "SELECT valor FROM configuracoes WHERE chave = 'aparencia.tema'")).toBe(
      '"escuro"',
    );
    expect(
      valor(destino, "SELECT valor FROM configuracoes WHERE chave = 'nuvem.palavras_ignoradas'"),
    ).toBe('["paciente","sessão"]');
    expect(valor(destino, 'SELECT count(*) FROM arquivos')).toBe(2);
    const salvo = valor<Uint8Array>(destino, "SELECT conteudo FROM arquivos WHERE tipo = 'logo'");
    expect(Array.from(salvo!)).toEqual(Array.from(logo));
  });
});

describe('casos da caça de bugs 1', () => {
  const pessoa = (id: string, extra: BancoLegado['pacientes'][number] = {}) => ({
    id,
    nome: `Pessoa Inventada ${id}`,
    cpf: '529.982.247-25',
    nacionalidade: 'Brasil',
    status: 'Ativo',
    ...extra,
  });

  it('nº 4: num consultório com pacientes, o código repetido ganha outro e o CPF repetido vai para o relatório', () => {
    const destino = novo();
    // Paciente cadastrado antes no app novo, com o mesmo código e o mesmo CPF do arquivo.
    destino.run(
      `INSERT INTO pacientes (id, criado_em, atualizado_em, codigo, nome, cpf, status)
       VALUES ('ja-estava', '2026-11-01', '2026-11-01', 'P000001', 'Paciente Teste', '52998224725', 'ativo')`,
    );
    const origem = legado({
      ...vazio(),
      pacientes: [pessoa('P000001'), pessoa('P000002', { cpf: '' })],
      sessoes: [
        { id: 1, paciente_id: 'P000001', data: '01/02/2024', valor: 100, paga: 1 },
        { id: 2, paciente_id: 'P000002', data: '02/02/2024', valor: 50, paga: 0 },
      ],
    });
    expect(previaImportacao(origem, destino)).toEqual({
      pacientesNoBanco: 1,
      pacientesNoArquivo: 2,
      jaImportou: false,
      codigosIguais: 1,
      cpfsIguais: 1,
    });
    const { relatorio } = importar(origem, destino);
    expect(relatorio.conferencia.verificacoes.filter((v) => !v.ok)).toEqual([]);
    const codigos = destino
      .all<{ codigo: string }>('SELECT codigo FROM pacientes ORDER BY codigo')
      .map((p) => p.codigo);
    expect(codigos).toEqual(['P000001', 'P000002', 'P000003']);
    expect(relatorio.codigosNovos).toEqual([{ antigo: 'P000001', novo: 'P000003' }]);
    expect(relatorio.cpfsJaCadastrados).toEqual([{ codigo: 'P000003', existente: 'P000001' }]);
    // A sessão do P000001 do arquivo foi para o paciente importado (agora P000003).
    expect(
      valor(
        destino,
        'SELECT p.codigo FROM sessoes s JOIN pacientes p ON p.id = s.paciente_id WHERE s.legado_id = 1',
      ),
    ).toBe('P000003');
    expect(formatarRelatorio(relatorio)).toContain('P000001 → P000003');
  });

  it('nº 8: código com espaço no fim não separa o paciente das sessões; a conferência confere o vínculo', () => {
    const { relatorio, destino } = importar(
      legado({
        ...vazio(),
        pacientes: [pessoa('P000001 ')],
        sessoes: [{ id: 1, paciente_id: 'P000001 ', data: '01/02/2024', valor: 100, paga: 1 }],
      }),
    );
    expect(relatorio.pacientesSemCadastro).toEqual([]);
    expect(valor(destino, 'SELECT count(*) FROM pacientes')).toBe(1);
    const vinculo = relatorio.conferencia.verificacoes.find(
      (v) => v.id === 'sessoes.no_paciente_certo',
    );
    expect(vinculo).toMatchObject({ antes: 1, depois: 1, ok: true });
  });

  it('nº 8: a conferência confere os textos das sessões (evolução em bytes UTF-8 é lida)', () => {
    const origem = legado({
      ...vazio(),
      pacientes: [pessoa('P000001')],
      sessoes: [
        {
          id: 1,
          paciente_id: 'P000001',
          data: '01/02/2024',
          objetivo: 'Objetivo inventado',
          descricao: new TextEncoder().encode('Evolução inventada em bytes'),
          observacoes: 'Obs.',
        },
        { id: 2, paciente_id: 'P000001', data: '02/02/2024', descricao: new Uint8Array([0xff]) },
      ],
    });
    const { relatorio, destino } = importar(origem);
    expect(valor(destino, 'SELECT evolucao FROM sessoes WHERE legado_id = 1')).toBe(
      'Evolução inventada em bytes',
    );
    const v = (id: string) => relatorio.conferencia.verificacoes.find((x) => x.id === id);
    expect(v('textos.sessoes.objetivo')).toMatchObject({ antes: 1, depois: 1, ok: true });
    expect(v('textos.sessoes.observacoes')).toMatchObject({ antes: 1, depois: 1, ok: true });
    // Os bytes que não são texto ficam só em legado_linhas, e a conferência mostra.
    expect(v('textos.sessoes.descricao')).toMatchObject({ antes: 2, depois: 1, ok: false });
  });

  it('nº 8: sessão no paciente errado aparece na conferência', () => {
    const origem = legado({
      ...vazio(),
      pacientes: [pessoa('P000001')],
      sessoes: [{ id: 1, paciente_id: 'P000001', data: '01/02/2024' }],
    });
    const { destino, importacaoId } = importar(origem);
    // Simula a importação errando: a sessão num outro paciente, com o mesmo código.
    destino.run(
      `INSERT INTO pacientes (id, criado_em, atualizado_em, codigo, nome, status)
       VALUES ('outro', '2026-11-01', '2026-11-01', 'P000001', 'Outro', 'ativo')`,
    );
    destino.run("UPDATE sessoes SET paciente_id = 'outro'");
    const vinculo = conferir(origem, destino, importacaoId, inspecionar(origem)).verificacoes.find(
      (v) => v.id === 'sessoes.no_paciente_certo',
    );
    expect(vinculo).toMatchObject({ antes: 1, depois: 0, ok: false });
  });

  it('nº 7 e nº 5: "Brasil" vira "Brasileira" e o CPF gravado como número ganha o zero', () => {
    const { destino } = importar(
      legado({
        ...vazio(),
        pacientes: [
          pessoa('P000001', { cpf: 4744645712 }),
          pessoa('P000002', { nacionalidade: 'Venezuela', cpf: '' }),
        ],
      }),
    );
    expect(destino.all('SELECT codigo, nacionalidade, cpf FROM pacientes ORDER BY codigo')).toEqual(
      [
        { codigo: 'P000001', nacionalidade: 'Brasileira', cpf: '04744645712' },
        { codigo: 'P000002', nacionalidade: 'Venezuelana', cpf: null },
      ],
    );
    // O original continua guardado.
    expect(
      valor(destino, "SELECT linha_json FROM legado_linhas WHERE chave_original = 'P000001'"),
    ).toContain('"nacionalidade":"Brasil"');
  });

  it('nº 11: formatos raros entram e a conferência em SQL lê "r$" minúsculo e "1,500.00"', () => {
    const { relatorio, destino } = importar(
      legado({
        ...vazio(),
        pacientes: [pessoa('P000001')],
        sessoes: [
          {
            id: 1,
            paciente_id: 'P000001',
            data: '05/03/24',
            hora: '08:00:00',
            valor: 'r$ 150',
            paga: 1,
          },
          {
            id: 2,
            paciente_id: 'P000001',
            data: '06/03/2024 10:00',
            hora: '10h',
            valor: '1,500.00',
            paga: 1,
          },
        ],
      }),
    );
    expect(relatorio.conferencia.verificacoes.filter((v) => !v.ok)).toEqual([]);
    expect(relatorio.conferencia.totais).toMatchObject({
      centavosAntes: 165000,
      centavosDepois: 165000,
    });
    expect(
      destino.all('SELECT data, hora_inicio, valor_centavos FROM sessoes ORDER BY legado_id'),
    ).toEqual([
      { data: '2024-03-05', hora_inicio: '08:00', valor_centavos: 15000 },
      { data: '2024-03-06', hora_inicio: '10:00', valor_centavos: 150000 },
    ]);
  });
});

describe('arquivos que não são banco da versão antiga', () => {
  it('recusa o que não é SQLite, explicando', () => {
    expect(() =>
      conferirCabecalho(new TextEncoder().encode('PK\x03\x04 um zip qualquer'.repeat(40))),
    ).toThrow(/não é o banco da versão antiga/);
  });

  it('recusa SQLite de outro programa', () => {
    const b = abrirBancoNode();
    b.exec('CREATE TABLE clientes (id INTEGER)');
    expect(() => importar(b)).toThrow(/tabela de pacientes/);
  });

  it('recusa banco danificado sem estragar nada', async () => {
    const { mkdtempSync, readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const caminho = join(mkdtempSync(join(tmpdir(), 'psixia-teste-')), 'legado.db');
    const b = abrirBancoNode(caminho);
    escreverBancoLegado(b, bancoLegadoPadrao(), 'v1.0.6.0');
    b.close();
    const bytes = new Uint8Array(readFileSync(caminho));
    // Estraga páginas do meio do arquivo (mantém o cabeçalho).
    for (let i = 4096 * 3; i < 4096 * 5 && i < bytes.length; i++) bytes[i] = 0xff;
    let erro: unknown;
    try {
      verificarBytes({ abrirCopia: abrirCopiaNode, abrirMemoria: () => abrirBancoNode() }, bytes);
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ErroImportacao);
    expect((erro as ErroImportacao).codigo).toBe('banco_corrompido');
  });
});

describe('verificador (sem gravar nada)', () => {
  it('lê os bytes de um arquivo e devolve o relatório', async () => {
    const { mkdtempSync, readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const caminho = join(mkdtempSync(join(tmpdir(), 'psixia-teste-')), 'minhaclinica.db');
    const b = abrirBancoNode(caminho);
    escreverBancoLegado(b, bancoLegadoPadrao(), 'v1.0.6.0');
    b.close();
    const bytes = new Uint8Array(readFileSync(caminho));
    const r = verificarBytes(
      { abrirCopia: abrirCopiaNode, abrirMemoria: () => abrirBancoNode() },
      bytes,
      'minhaclinica.db',
    );
    expect(r.conferencia.ok).toBe(true);
    expect(r.arquivo.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(Buffer.compare(readFileSync(caminho), bytes)).toBe(0);
  });
});
