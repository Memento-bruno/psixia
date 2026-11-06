import { describe, expect, it } from 'vitest';
import {
  camposDesconhecidos,
  dataPorExtenso,
  declaracao,
  documentoDoModelo,
  type Profissional,
  preencher,
  recibo,
} from './textos';

// Pessoas INVENTADAS.
const PRO: Profissional = {
  nome: 'Joana Conceição Araújo',
  crp: '06/123456',
  cpf: null,
  cidade: 'São Paulo',
  uf: 'SP',
};
const PAC = { nome: 'Luís Antônio Gonçalves', cpf: '52998224725' };
const S = { data: '2026-10-14', hora_inicio: '14:00', duracao_min: 45, valor_centavos: 15000 };

describe('recibo e declaração', () => {
  it('recibo de uma sessão, com valor por extenso e CPF formatado', () => {
    const r = recibo(PRO, PAC, [S], '2026-10-21');
    expect(r.texto).toBe(
      'Eu, Joana Conceição Araújo, psicólogo(a), CRP 06/123456, declaro que recebi de Luís Antônio Gonçalves, CPF nº 529.982.247-25, a quantia de R$ 150,00 (cento e cinquenta reais), referente à sessão de psicoterapia realizada em 14/10/2026.',
    );
    expect(r.localData).toBe('São Paulo/SP, 21 de outubro de 2026');
  });

  it('recibo de falta paga não diz que a sessão foi realizada', () => {
    const r = recibo(PRO, PAC, [{ ...S, falta: true }], '2026-10-21');
    expect(r.texto).toContain('referente à sessão de psicoterapia agendada para 14/10/2026.');
    expect(r.texto).not.toContain('realizada');
    const v = recibo(PRO, PAC, [S, { ...S, data: '2026-10-07', falta: true }], '2026-10-21');
    expect(v.texto).toContain(
      'às 2 sessões de psicoterapia agendadas para 07/10/2026 e 14/10/2026.',
    );
    // Modelo da psicóloga com {realizadas}: o campo não afirma "realizada" quando há falta.
    const m = recibo(PRO, PAC, [{ ...S, falta: true }], '2026-10-21', {
      titulo: 'Recibo',
      texto: 'Sessão {realizadas}.',
    });
    expect(m.texto).toBe('Sessão agendada.');
  });

  it('recibo de várias sessões soma e lista as datas em ordem', () => {
    const r = recibo(
      PRO,
      { ...PAC, cpf: null },
      [S, { ...S, data: '2026-10-07' }, { ...S, data: '2026-09-30', valor_centavos: 12050 }],
      '2026-10-21',
    );
    expect(r.texto).toContain('recebi de Luís Antônio Gonçalves a quantia de R$ 420,50');
    expect(r.texto).toContain('(quatrocentos e vinte reais e cinquenta centavos)');
    expect(r.texto).toContain(
      'às 3 sessões de psicoterapia realizadas em 30/09/2026, 07/10/2026 e 14/10/2026.',
    );
  });

  it('declaração usa a duração e a hora da sessão; sem hora, sem buraco', () => {
    expect(declaracao(PRO, PAC, S, '2026-10-21').texto).toContain(
      'esteve em atendimento psicológico no dia 14/10/2026, às 14h00, com duração de 45 minutos.',
    );
    const semHora = declaracao(
      PRO,
      PAC,
      { ...S, hora_inicio: null, duracao_min: null },
      '2026-10-21',
    );
    expect(semHora.texto).toMatch(/no dia 14\/10\/2026\.$/);
  });

  it('declaração de várias sessões lista os dias em ordem', () => {
    const d = declaracao(
      PRO,
      PAC,
      [S, { ...S, data: '2026-09-30' }, { ...S, data: '2026-10-07' }],
      '2026-10-21',
    );
    expect(d.texto).toContain(
      'esteve em atendimento psicológico nos dias 30/09/2026, 07/10/2026 e 14/10/2026, em 3 sessões.',
    );
  });

  it('CNPJ e contato (endereço, telefone, e-mail) vão para o pé do documento', () => {
    const r = recibo(
      {
        ...PRO,
        cnpj: '12345678000195',
        logradouro: 'Rua Inventada',
        numero: '100',
        cep: '01310100',
        telefone: '(11) 98888-7777',
      },
      PAC,
      [S],
      '2026-10-21',
    );
    expect(r.profissional.cnpj).toBe('12.345.678/0001-95');
    expect(r.profissional.contato).toBe(
      'Rua Inventada, 100 · São Paulo/SP · CEP 01310-100 · (11) 98888-7777',
    );
  });

  it('data por extenso', () => {
    expect(dataPorExtenso('2026-03-01')).toBe('1º de março de 2026');
    expect(recibo({ ...PRO, cidade: null }, PAC, [S], '2026-12-25').localData).toBe(
      '25 de dezembro de 2026',
    );
  });
});

describe('modelos com campos entre chaves', () => {
  it('modelo próprio do recibo troca os campos e mantém o resto do texto', () => {
    const d = recibo(PRO, PAC, [S], '2026-10-20', {
      titulo: 'Recibo nº 1',
      texto: 'Recebi de {paciente} {valor} ({valor_extenso}).\n\nObrigada, {profissional}.',
    });
    expect(d.titulo).toBe('Recibo nº 1');
    expect(d.texto).toBe(
      'Recebi de Luís Antônio Gonçalves R$ 150,00 (cento e cinquenta reais).\n\nObrigada, Joana Conceição Araújo.',
    );
  });

  it('documento novo usa os dados do paciente e a data de hoje', () => {
    const d = documentoDoModelo(
      'documento',
      {
        titulo: 'Atestado',
        texto:
          'Atesto que {paciente}, nascido(a) em {nascimento_paciente}. {cidade}, {data_emissao}.',
      },
      PRO,
      { ...PAC, nascimento: '1990-12-25' },
      [],
      '2026-10-20',
    );
    expect(d.texto).toBe(
      'Atesto que Luís Antônio Gonçalves, nascido(a) em 25/12/1990. São Paulo/SP, 20 de outubro de 2026.',
    );
  });

  it('campo com erro de digitação é apontado e não some do texto', () => {
    expect(camposDesconhecidos('Eu, {profisional}, recebi de {paciente} { valor }.')).toEqual([
      'profisional',
    ]);
    expect(preencher('Oi {nada}, {paciente}', { paciente: 'Ana' })).toBe('Oi {nada}, Ana');
  });
});
