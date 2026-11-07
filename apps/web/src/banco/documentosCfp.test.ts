// Grupo C: registro dos documentos emitidos (finalidade, destinatário, entrega, devolutiva, PDF
// assinado), modelos prontos e rede de encaminhamento. Pessoas e textos INVENTADOS.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { aplicarMigracoes, type Banco, valor } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { describe, expect, it } from 'vitest';
import { montarCfp, rascunhoVazio } from '../documentos/cfp';
import { MODELOS_PRONTOS, TIPOS_PRONTOS } from '../documentos/prontos';
import { camposDoContato } from '../documentos/rede';
import { camposDesconhecidos, documentoDoModelo, preencher } from '../documentos/textos';
import { apagarDadosDePacientes } from './apagarDados';
import { modeloAtivo, salvarModeloDocumento } from './modelosDocumento';
import type { ErroValidacao } from './pacientes';
import {
  anexarAssinado,
  listarDocumentosEmitidos,
  obterAssinado,
  registrarDevolutiva,
  registrarDocumento,
  registrarEntrega,
  removerAssinado,
} from './profissional';
import {
  arquivarContatoRede,
  excluirContatoRede,
  listarRede,
  obterContatoRede,
  salvarContatoRede,
} from './rede';

/** PDFs assinados INVENTADOS (scripts/gerar-pdf-assinado-teste.ts). */
const pdfTeste = (nome: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, '..', '..', 'tests', 'arquivos', nome)));

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  b.run(
    "INSERT INTO pacientes (id, criado_em, atualizado_em, codigo, nome, status) VALUES ('p', 'x', 'x', 'P000001', 'Paciente de Exemplo', 'ativo')",
  );
  return b;
}

const PRO = { nome: 'Joana Inventada', crp: '06/123456', cpf: null, cidade: 'Santos', uf: 'SP' };
const PAC = { nome: 'Paciente de Exemplo', cpf: null, valor_sessao_centavos: 15000 };
const em = new Date('2026-11-06T12:00:00Z');

const erros = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as ErroValidacao).erros;
  }
  return {};
};

function laudo(b: Banco): string {
  const r = { ...rascunhoVazio('laudo', 'Paciente de Exemplo'), finalidade: 'Avaliação inventada' };
  const dados = montarCfp(r, { nome: 'Joana', crp: '06/1', cpf: null }, 'Santos/SP');
  registrarDocumento(b, 'p', dados, em, undefined, {
    finalidade: r.finalidade,
    destinatario: 'Escola Inventada',
  });
  return valor<string>(b, 'SELECT id FROM documentos_emitidos LIMIT 1') as string;
}

describe('registro dos documentos emitidos', () => {
  it('guarda tipo, finalidade e destinatário; os do CFP numa sequência só', () => {
    const b = novo();
    const r = rascunhoVazio('atestado', 'Paciente de Exemplo');
    const dados = montarCfp(r, { nome: 'Joana', crp: '06/1', cpf: null }, '');
    expect(registrarDocumento(b, 'p', dados, em, undefined, { finalidade: 'Faltas' })).toBe(
      '2026-0001',
    );
    laudo(b);
    const [l, a] = listarDocumentosEmitidos(b, 'p');
    expect(l?.numero).toBe('2026-0002');
    expect(l?.tipo).toBe('cfp_laudo');
    expect(l?.nomeTipo).toBe('Laudo psicológico');
    expect(l?.finalidade).toBe('Avaliação inventada');
    expect(l?.destinatario).toBe('Escola Inventada');
    expect(l?.pedeDevolutiva).toBe(true);
    expect(a?.tipo).toBe('cfp_atestado');
    expect(a?.pedeDevolutiva).toBe(false);
  });

  it('recibo e modelos prontos ganham a finalidade padrão', () => {
    const b = novo();
    const contrato = documentoDoModelo(
      'contrato',
      MODELOS_PRONTOS.contrato,
      PRO,
      PAC,
      [],
      '2026-11-06',
    );
    registrarDocumento(b, 'p', contrato, em);
    const [d] = listarDocumentosEmitidos(b, 'p');
    expect(d?.finalidade).toBe('Combinar as regras do atendimento');
    expect(d?.nomeTipo).toBe('Contrato terapêutico');
  });

  it('entrega: valida, guarda e apaga', () => {
    const b = novo();
    const id = laudo(b);
    expect(erros(() => registrarEntrega(b, id, { em: '', a: ' ', forma: 'maos' }))).toEqual({
      em: 'Escolha a data da entrega.',
      a: 'Diga a quem foi entregue.',
    });
    registrarEntrega(b, id, { em: '2026-11-07', a: 'Mãe da paciente', forma: 'maos' });
    expect(listarDocumentosEmitidos(b, 'p')[0]?.entrega).toEqual({
      em: '2026-11-07',
      a: 'Mãe da paciente',
      forma: 'maos',
    });
    registrarEntrega(b, id, null);
    expect(listarDocumentosEmitidos(b, 'p')[0]?.entrega).toBeNull();
  });

  it('devolutiva: com data, ou sem data e com o motivo', () => {
    const b = novo();
    const id = laudo(b);
    expect(erros(() => registrarDevolutiva(b, id, { em: null, obs: ' ' })).obs).toMatch(/por que/);
    registrarDevolutiva(b, id, { em: null, obs: 'Paciente mudou de cidade (inventado).' });
    expect(listarDocumentosEmitidos(b, 'p')[0]?.devolutiva).toEqual({
      em: null,
      obs: 'Paciente mudou de cidade (inventado).',
    });
    registrarDevolutiva(b, id, { em: '2026-11-10', obs: '' });
    expect(listarDocumentosEmitidos(b, 'p')[0]?.devolutiva).toEqual({
      em: '2026-11-10',
      obs: null,
    });
  });

  it('PDF assinado: só PDF com assinatura, troca o anterior, baixa e tira', async () => {
    const b = novo();
    const id = laudo(b);
    await expect(anexarAssinado(b, id, new TextEncoder().encode('não é pdf'))).rejects.toThrow(
      /PDF/,
    );
    await expect(
      anexarAssinado(b, id, new TextEncoder().encode('%PDF-1.7 sem assinatura')),
    ).rejects.toThrow(/não tem assinatura digital/);
    expect(listarDocumentosEmitidos(b, 'p')[0]?.assinado).toBe(false);
    const govbr = pdfTeste('assinado-govbr-inventado.pdf');
    const duas = pdfTeste('assinado-duas-pessoas-inventado.pdf');
    expect(await anexarAssinado(b, id, govbr)).toEqual([
      { nome: 'Joana Inventada Araújo', em: expect.any(String), govbr: true },
    ]);
    await anexarAssinado(b, id, duas);
    expect(
      valor(
        b,
        "SELECT count(*) FROM arquivos WHERE tipo = 'documento_assinado' AND excluido_em IS NULL",
      ),
    ).toBe(1);
    const emitido = listarDocumentosEmitidos(b, 'p')[0];
    expect(emitido?.assinado).toBe(true);
    expect(emitido?.assinaturas.map((a) => [a.nome, a.govbr])).toEqual([
      ['Joana Inventada Araújo', true],
      ['Paciente Inventado de Souza', false],
    ]);
    const a = obterAssinado(b, id);
    expect(a?.nome).toBe('Laudo Psicológico 2026-0001 assinado.pdf');
    expect(a?.bytes).toEqual(duas);
    removerAssinado(b, id);
    expect(listarDocumentosEmitidos(b, 'p')[0]?.assinado).toBe(false);
    expect(listarDocumentosEmitidos(b, 'p')[0]?.assinaturas).toEqual([]);
    expect(valor(b, 'SELECT assinaturas FROM documentos_emitidos WHERE id = ?', [id])).toBeNull();
    expect(obterAssinado(b, id)).toBeNull();
  });

  it('apagar os dados de pacientes leva os PDFs assinados junto', async () => {
    const b = novo();
    const id = laudo(b);
    await anexarAssinado(b, id, pdfTeste('assinado-govbr-inventado.pdf'));
    apagarDadosDePacientes(b);
    expect(valor(b, "SELECT count(*) FROM arquivos WHERE tipo = 'documento_assinado'")).toBe(0);
  });
});

describe('modelos prontos', () => {
  it('cada pronto usa só campos que existem para ele', () => {
    for (const t of TIPOS_PRONTOS) {
      const m = MODELOS_PRONTOS[t];
      expect(camposDesconhecidos(`${m.titulo} ${m.texto}`, t), t).toEqual([]);
    }
    // O campo do responsável não existe fora do termo do menor.
    expect(camposDesconhecidos('{responsavel}', 'contrato')).toEqual(['responsavel']);
  });

  it('contrato sai com o valor da sessão por extenso e a assinatura do paciente', () => {
    const d = documentoDoModelo('contrato', MODELOS_PRONTOS.contrato, PRO, PAC, [], '2026-11-06');
    expect(d.texto).toContain('R$ 150,00 (cento e cinquenta reais)');
    expect(d.texto).toMatch(/sigilo/i);
    expect(d.texto).toMatch(/LGPD|13\.709/);
    expect(d.texto).toMatch(/transcrição/);
    expect(d.assinantes).toEqual([{ papel: 'Paciente', nome: 'Paciente de Exemplo' }]);
  });

  it('campos extras vazios viram linha para preencher à mão', () => {
    const d = documentoDoModelo(
      'consentimento_menor',
      MODELOS_PRONTOS.consentimento_menor,
      PRO,
      PAC,
      [],
      '2026-11-06',
      { responsavel: 'Responsável Inventado' },
    );
    expect(d.texto).toContain('Eu, Responsável Inventado, CPF ____');
    expect(d.assinantes).toEqual([{ papel: 'Responsável legal', nome: 'Responsável Inventado' }]);
  });

  it('a psicóloga personaliza um pronto e volta a valer o dela', () => {
    const b = novo();
    expect(modeloAtivo(b, 'contrato')).toBeNull();
    salvarModeloDocumento(b, {
      tipo: 'contrato',
      nome: '',
      titulo: 'Meu contrato',
      texto: 'Contrato de {paciente}, valor {valor_sessao}.',
    });
    expect(modeloAtivo(b, 'contrato')?.nome).toBe('Contrato terapêutico');
    // Campo de sessão (datas, valor das sessões escolhidas) não vale no contrato.
    expect(
      erros(() =>
        salvarModeloDocumento(b, { tipo: 'contrato', nome: '', titulo: 'X', texto: '{datas}' }),
      ).texto,
    ).toMatch(/Campos de sessão/);
  });
});

describe('rede de encaminhamento', () => {
  it('cadastra, altera, arquiva e exclui', () => {
    const b = novo();
    expect(erros(() => salvarContatoRede(b, { ...vazio(), nome: ' ', email: 'x' }))).toEqual({
      nome: 'Escreva o nome do profissional ou do serviço.',
      email: 'E-mail inválido.',
    });
    const id = salvarContatoRede(b, { ...vazio(), nome: 'Dra. Ana Exemplo', registro: 'CRM 1' });
    salvarContatoRede(b, { ...vazio(), nome: 'CAPS Inventado', categoria: 'caps' });
    salvarContatoRede(b, { ...vazio(), nome: 'Dra. Ana Exemplo', telefone: '(11) 90000-0000' }, id);
    expect(obterContatoRede(b, id)?.telefone).toBe('(11) 90000-0000');
    arquivarContatoRede(b, id, true);
    expect(listarRede(b).map((c) => [c.nome, c.arquivado])).toEqual([
      ['CAPS Inventado', false],
      ['Dra. Ana Exemplo', true],
    ]);
    excluirContatoRede(b, id);
    expect(listarRede(b)).toHaveLength(1);
  });

  it('preenche a carta de encaminhamento', () => {
    const campos = camposDoContato({
      ...vazio(),
      nome: 'Dra. Ana Exemplo',
      registro: 'CRM 000000',
      servico: 'Clínica Inventada',
      telefone: '(11) 90000-0000',
    });
    expect(campos).toEqual({
      destino: 'Dra. Ana Exemplo',
      destino_categoria: 'Psiquiatra · CRM 000000 · Clínica Inventada',
      destino_contato: '(11) 90000-0000',
    });
    const d = documentoDoModelo(
      'encaminhamento',
      MODELOS_PRONTOS.encaminhamento,
      PRO,
      PAC,
      [],
      '2026-11-06',
      { ...campos, motivo: 'Avaliação psiquiátrica.' },
    );
    expect(preencher(d.texto, {})).toContain('Ao(À) Dra. Ana Exemplo\nPsiquiatra · CRM 000000');
    expect(d.texto).toContain('Motivo: Avaliação psiquiátrica.');
  });
});

function vazio() {
  return {
    nome: '',
    categoria: 'psiquiatra' as const,
    registro: null,
    servico: null,
    telefone: null,
    email: null,
    endereco: null,
    observacoes: null,
  };
}
