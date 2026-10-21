import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { describe, expect, it } from 'vitest';
import { PACIENTES_EXEMPLO } from '../dados/exemplo';
import { gravarExemplo, listarPacientes } from './consultas';
import { exportarPlanilha } from './exportar';
import { obterFormulario, salvarFormulario } from './formularios';
import { importarPlanilhaPacientes, lerCsv } from './planilhaPacientes';

function comExemplo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  gravarExemplo(b, PACIENTES_EXEMPLO);
  return b;
}

describe('planilhas', () => {
  it('lê CSV com ; ou , e aspas', () => {
    expect(lerCsv('﻿a;b\r\n"x;1";"di""z"\r\n\r\n')).toEqual([
      ['a', 'b'],
      ['x;1', 'di"z'],
    ]);
    expect(lerCsv('nome,cpf\nAna,123')).toEqual([
      ['nome', 'cpf'],
      ['Ana', '123'],
    ]);
  });

  it('exporta pacientes e sessões no formato do Excel brasileiro, com filtros', () => {
    const b = comExemplo();
    const p = exportarPlanilha(b, 'pacientes');
    expect(p.csv.startsWith('﻿Código;Nome;')).toBe(true);
    expect(p.linhas).toBe(PACIENTES_EXEMPLO.length);
    const carlos = listarPacientes(b).find((x) => x.nome.startsWith('Carlos'));
    const s = exportarPlanilha(b, 'sessoes', { pacienteId: carlos?.id ?? '' });
    expect(s.linhas).toBe(3);
    expect(s.csv).toContain(';150,00;');
    expect(s.csv).toContain('Faltou');
    expect(exportarPlanilha(b, 'sessoes', { ano: '1999' }).linhas).toBe(0);
  });

  it('exporta a anamnese só de quem tem, com uma coluna por pergunta', () => {
    const b = comExemplo();
    const ana = listarPacientes(b)[0];
    if (!ana) throw new Error('sem pacientes');
    const f = obterFormulario(b, ana.id, 'anamnese');
    const campo = f.secoes[0]?.campos[0];
    if (!campo) throw new Error('sem campo');
    salvarFormulario(b, ana.id, 'anamnese', {
      [campo.id]: { texto: 'Plano; inventado', sim: null },
    });
    const a = exportarPlanilha(b, 'anamnese');
    expect(a.linhas).toBe(1);
    expect(a.csv).toContain('Plano para as sessões de terapia');
    expect(a.csv).toContain('"Plano; inventado"');
  });

  it('cadastra pacientes da planilha e diz por que recusou as outras linhas', () => {
    const b = comExemplo();
    const r = importarPlanilhaPacientes(
      b,
      [
        'Nome;Data de nascimento;CPF;E-mail;Celular;Valor',
        'Pessoa Inventada Um;25/12/1990;;um@exemplo.com;(11) 98888-7777;150,00',
        'Pessoa Inventada Dois;;529.982.247-25;;;',
        'Repetida;;52998224725;;;',
        ';;;;;',
        'Data Ruim;31/02/1990;;;;',
        'Valor Ruim;;;;;abc',
      ].join('\n'),
    );
    expect(r.importados).toBe(2);
    expect(r.recusados.map((x) => [x.linha, x.motivo])).toEqual([
      [4, 'CPF já cadastrado.'],
      [6, 'Data de nascimento inválida. Use DD/MM/AAAA.'],
      [7, 'Valor inválido. Ex.: 150,00'],
    ]);
    expect(listarPacientes(b).some((p) => p.nome === 'Pessoa Inventada Um')).toBe(true);
  });
});
