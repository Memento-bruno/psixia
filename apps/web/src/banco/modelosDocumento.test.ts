import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { describe, expect, it } from 'vitest';
import {
  camposDesconhecidos,
  declaracao,
  MODELOS_PADRAO,
  preencher,
  recibo,
} from '../documentos/textos';
import {
  arquivarModeloDocumento,
  listarModelosDocumento,
  modeloAtivo,
  salvarModeloDocumento,
} from './modelosDocumento';
import type { ErroValidacao } from './pacientes';
import { registrarDocumento } from './profissional';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

// Pessoas INVENTADAS.
const PRO = { nome: 'Joana Araújo', crp: '06/123456', cpf: null, cidade: 'Santos', uf: 'SP' };
const PAC = { nome: 'Luís Gonçalves', cpf: null };
const S = { data: '2026-10-14', hora_inicio: '14:00', duracao_min: 50, valor_centavos: 15000 };

const erros = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as ErroValidacao).erros;
  }
  return {};
};

describe('modelos de documento', () => {
  it('o recibo personalizado substitui o padrão e cada mudança sobe a versão', () => {
    const b = novo();
    expect(modeloAtivo(b, 'recibo')).toBeNull();
    const texto = 'Recebi de {paciente} o valor de {valor} em {datas}. Obrigada!';
    const id = salvarModeloDocumento(b, { tipo: 'recibo', nome: '', titulo: 'Recibo', texto });
    // Salvar de novo o recibo (sem id) altera o mesmo modelo.
    expect(
      salvarModeloDocumento(b, { tipo: 'recibo', nome: '', titulo: 'Recibo', texto: `${texto}!` }),
    ).toBe(id);
    const m = modeloAtivo(b, 'recibo');
    expect(m?.versao).toBe(2);
    expect(recibo(PRO, PAC, [S], '2026-10-21', m ?? undefined).texto).toBe(
      'Recebi de Luís Gonçalves o valor de R$ 150,00 em 14/10/2026. Obrigada!!',
    );
    // Sem mudar o texto, a versão fica.
    salvarModeloDocumento(b, { tipo: 'recibo', nome: '', titulo: 'Recibo', texto: `${texto}!` });
    expect(modeloAtivo(b, 'recibo')?.versao).toBe(2);
    // Voltar ao padrão = arquivar.
    arquivarModeloDocumento(b, id, true);
    expect(modeloAtivo(b, 'recibo')).toBeNull();
  });

  it('recusa campo que não existe e campo de sessão num documento novo', () => {
    const b = novo();
    expect(
      erros(() =>
        salvarModeloDocumento(b, { tipo: 'recibo', nome: '', titulo: 'R', texto: 'Oi {pacinte}' }),
      ).texto,
    ).toContain('{pacinte}');
    expect(
      erros(() =>
        salvarModeloDocumento(b, {
          tipo: 'documento',
          nome: 'Atestado',
          titulo: 'Atestado',
          texto: 'Valor {valor}',
        }),
      ).texto,
    ).toContain('só valem no recibo');
    expect(
      erros(() =>
        salvarModeloDocumento(b, { tipo: 'documento', nome: ' ', titulo: 'A', texto: 'x' }),
      ).nome,
    ).toBeTruthy();
  });

  it('documento emitido guarda o modelo e a versão', () => {
    const b = novo();
    const id = salvarModeloDocumento(b, {
      tipo: 'documento',
      nome: 'Atestado',
      titulo: 'Atestado psicológico',
      texto: 'Atesto que {paciente} está em acompanhamento.\n\n{cidade}, {data_emissao}.',
    });
    expect(listarModelosDocumento(b).map((m) => m.nome)).toEqual(['Atestado']);
    const pac = b.all<{ id: string }>(
      `INSERT INTO pacientes (id, criado_em, atualizado_em, codigo, nome, status, nascimento_confirmado)
       VALUES ('p1', 'x', 'x', 'P000001', 'Luís', 'ativo', 0) RETURNING id`,
    );
    registrarDocumento(
      b,
      pac[0]?.id ?? '',
      recibo(PRO, PAC, [S], '2026-10-21'),
      new Date('2026-10-21T12:00:00Z'),
      { id, versao: 1 },
    );
    expect(b.all('SELECT modelo_documento_id, modelo_versao FROM documentos_emitidos')).toEqual([
      { modelo_documento_id: id, modelo_versao: 1 },
    ]);
  });
});

describe('campos dos modelos', () => {
  it('os textos padrão não usam campo desconhecido e saem como sempre saíram', () => {
    expect(camposDesconhecidos(MODELOS_PADRAO.recibo.texto)).toEqual([]);
    expect(camposDesconhecidos(MODELOS_PADRAO.declaracao.texto)).toEqual([]);
    expect(declaracao(PRO, PAC, S, '2026-10-21').texto).toBe(
      'Eu, Joana Araújo, psicólogo(a), CRP 06/123456, declaro, para os devidos fins, que Luís Gonçalves esteve em atendimento psicológico no dia 14/10/2026, às 14h00, com duração de 50 minutos.',
    );
  });
  it('campo desconhecido fica como está, sem sumir texto', () => {
    expect(preencher('Olá {nome} e {paciente}', { paciente: 'Ana' })).toBe('Olá {nome} e Ana');
  });
});
