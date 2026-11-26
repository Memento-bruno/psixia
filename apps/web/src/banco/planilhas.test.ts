import { aplicarMigracoes, type Banco } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { describe, expect, it } from 'vitest';
import { numerosPainel } from '../app/painel';
import { PACIENTES_EXEMPLO } from '../dados/exemplo';
import { gravarExemplo, listarPacientes } from './consultas';
import { exportarPlanilha, levaTextoClinico, montarCsv } from './exportar';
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

  it('texto que o Excel leria como fórmula vai com apóstrofo; números e reais ficam como vieram', () => {
    const csv = montarCsv(
      ['a', 'b', 'c', 'd', 'e'],
      [['=HYPERLINK("x")', '+55 11 9', '-150,00', '-12,5%', '@soma']],
    );
    expect(csv.split('\r\n')[1]).toBe(`"'=HYPERLINK(""x"")";'+55 11 9;-150,00;-12,5%;'@soma`);
    // O lerCsv devolve como está; quem tira o apóstrofo é o importador de pacientes.
    const [, linha] = lerCsv(csv);
    expect(linha?.[1]).toBe("'+55 11 9");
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

  it('para a contabilidade: só as sessões do mês, sem texto clínico, com os totais', () => {
    const b = comExemplo();
    const meses = new Map<string, number>();
    for (const p of listarPacientes(b))
      for (const s of p.sessoes)
        if (s.data) meses.set(s.data.slice(0, 7), (meses.get(s.data.slice(0, 7)) ?? 0) + 1);
    const [mes, n] = [...meses].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    const c = exportarPlanilha(b, 'contabilidade', { ano: mes.slice(0, 4), mes: mes.slice(5, 7) });
    expect(c.linhas).toBe(n);
    expect(c.nome).toBe(`Psixia contabilidade ${mes}.csv`);
    expect(c.csv.startsWith('﻿Data;Paciente;CPF do paciente;Presença;Situação;Valor (R$)')).toBe(
      true,
    );
    expect(c.csv).toContain('Total recebido;');
    expect(c.csv).toContain('Total a receber;');
    expect(c.csv).not.toMatch(/Evolução|Objetivo/);
    // Todas as datas são do mês pedido.
    const datas = [...c.csv.matchAll(/^(\d\d)\/(\d\d)\/(\d{4});/gm)].map((m) => `${m[3]}-${m[2]}`);
    expect(new Set(datas)).toEqual(new Set([mes]));
    expect(levaTextoClinico('contabilidade')).toBe(false);
    expect(exportarPlanilha(b, 'contabilidade', { ano: '2026' }).linhas).toBe(0);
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

  it('CPF que perdeu o zero do começo no Excel é aceito (caça de bugs 1, nº 5)', () => {
    const b = comExemplo();
    const r = importarPlanilhaPacientes(
      b,
      [
        'Nome;Data de nascimento;CPF;E-mail;Celular;Valor',
        'Zero Inventado Um;;4744645712;;;',
        'Zero Inventado Dois;;047.446.457-12;;;',
        'Zero Inventado Tres;;1234567891;;;',
      ].join('\n'),
    );
    expect(r.importados).toBe(1);
    expect(r.recusados.map((x) => [x.linha, x.motivo])).toEqual([
      [3, 'CPF já cadastrado.'],
      [4, 'CPF inválido: confira os números.'],
    ]);
    expect(listarPacientes(b).find((p) => p.nome === 'Zero Inventado Um')?.cpf).toBe('04744645712');
  });

  it('reimportar a planilha não duplica pacientes sem CPF', () => {
    const b = comExemplo();
    const csv = [
      'Nome;Data de nascimento;CPF;E-mail;Celular;Valor',
      'Sem Cpf Inventado;10/05/1985;;;(11) 97777-6666;',
      'Sem Cpf Inventado;11/05/1985;;;(11) 97777-6666;',
      'Sem Cpf Inventado;10/05/1985;;;(11) 97777-6666;',
    ].join('\n');
    const antes = listarPacientes(b).length;
    const um = importarPlanilhaPacientes(b, csv);
    expect(um.importados).toBe(2);
    expect(um.recusados.map((x) => x.linha)).toEqual([4]);
    const dois = importarPlanilhaPacientes(b, csv);
    expect(dois.importados).toBe(0);
    expect(listarPacientes(b).length).toBe(antes + 2);
  });

  it('reimportar a planilha exportada não duplica quem veio sem CPF e com o nascimento 01/01/2000 do app antigo, e traz o valor', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    importarPlanilhaPacientes(
      b,
      'Nome;Data de nascimento;CPF;Celular\nLegado Sem Cpf Inventado;01/01/2000;;(11) 97777-5555\n',
    );
    // Como o app antigo deixa: 01/01/2000 é "não informado" (nascimento_confirmado = 0).
    b.run("UPDATE pacientes SET nascimento_confirmado = 0 WHERE nome = 'Legado Sem Cpf Inventado'");
    const { csv } = exportarPlanilha(b, 'pacientes', {});
    expect(importarPlanilhaPacientes(b, csv).importados).toBe(0);
    expect(listarPacientes(b)).toHaveLength(1);

    // Num consultório vazio, a planilha exportada traz também o valor da sessão.
    const outro = abrirBancoNode();
    aplicarMigracoes(outro);
    const comValor = montarCsv(['Nome', 'Valor da sessão (R$)'], [['Valor Inventado', '150,00']]);
    expect(importarPlanilhaPacientes(outro, comValor).importados).toBe(1);
    expect(outro.all<{ v: number }>('SELECT valor_sessao_centavos AS v FROM pacientes')).toEqual([
      { v: 15000 },
    ]);
  });

  it('a planilha de cada card tem as mesmas linhas que o número do card', () => {
    const b = comExemplo();
    const ps = listarPacientes(b);
    const ano = new Date().toISOString().slice(0, 4);
    const f = { ano, mes: null, pacienteId: null };
    const n = numerosPainel(ps, f);
    expect(exportarPlanilha(b, 'pacientes').linhas).toBe(n.pacientes);
    expect(exportarPlanilha(b, 'pacientes', { status: 'ativo' }).linhas).toBe(n.ativos);
    expect(exportarPlanilha(b, 'sessoes', { ano }).linhas).toBe(n.sessoes);
    expect(exportarPlanilha(b, 'sessoes', { ano, situacao: 'a_receber' }).linhas).toBe(
      n.sessoesAReceber,
    );
    const pagas = ps.flatMap((p) => p.sessoes).filter((s) => s.paga && s.data?.startsWith(ano));
    expect(exportarPlanilha(b, 'sessoes', { ano, situacao: 'recebido' }).linhas).toBe(pagas.length);
    const mes = pagas[0]?.data?.slice(5, 7) ?? '01';
    expect(exportarPlanilha(b, 'sessoes', { ano, mes }).linhas).toBe(
      numerosPainel(ps, { ano, mes, pacienteId: null }).sessoes,
    );
  });

  it('sem texto clínico: as colunas de evolução saem da planilha de sessões', () => {
    const b = comExemplo();
    const com = exportarPlanilha(b, 'sessoes');
    const sem = exportarPlanilha(b, 'sessoes', { semClinico: true });
    expect(com.csv).toContain('Evolução');
    expect(sem.csv).not.toContain('Evolução');
    expect(sem.csv).not.toContain('Objetivo');
    expect(sem.linhas).toBe(com.linhas);
    expect(sem.nome).toBe('Psixia sessoes sem texto clinico.csv');
    expect(levaTextoClinico('sessoes')).toBe(true);
    expect(levaTextoClinico('sessoes', { semClinico: true })).toBe(false);
    expect(levaTextoClinico('anamnese')).toBe(true);
    expect(levaTextoClinico('pacientes')).toBe(false);
  });
});
