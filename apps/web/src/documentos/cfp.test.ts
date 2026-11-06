// Documentos da Resolução CFP 06/2019: estrutura, checagens e montagem. Pessoas e textos INVENTADOS.
import { describe, expect, it } from 'vitest';
import {
  conferir,
  ESPECIES,
  ESPECIES_CFP,
  emTextoCorrido,
  entradaIA,
  instrucaoIA,
  montarCfp,
  podeEmitir,
  type RascunhoCfp,
  rascunhoVazio,
  secoesDe,
  termosClinicos,
  textoDeclaracao,
} from './cfp';

const PRO = { nome: 'Joana Inventada', crp: '06/123456', cpf: null, contato: null };

function preenchido(especie: RascunhoCfp['especie']): RascunhoCfp {
  const r = rascunhoVazio(especie, 'Paciente de Exemplo');
  const secoes = Object.fromEntries(
    secoesDe(especie, r.autores).map((s) => [s.id, `Texto inventado da seção ${s.titulo}.`]),
  );
  return {
    ...r,
    solicitante: 'Escola Inventada',
    tipoSolicitante: especie === 'declaracao' ? '' : 'Instituição de ensino',
    finalidade: 'Acompanhamento escolar',
    qualificacao: 'Especialista inventada',
    autores: r.autores.map(() => ({
      nome: 'Carlos Fictício',
      categoria: 'Psiquiatra',
      registro: '',
    })),
    secoes,
  };
}

const erros = (r: RascunhoCfp) => conferir(r).filter((a) => a.nivel === 'erro');
const avisos = (r: RascunhoCfp) => conferir(r).filter((a) => a.nivel === 'aviso');

describe('estrutura de cada documento (Res. CFP 06/2019)', () => {
  it('tem os seis tipos com o título que a Resolução manda', () => {
    expect(ESPECIES_CFP.map((e) => ESPECIES[e].titulo)).toEqual([
      'Declaração',
      'Atestado Psicológico',
      'Relatório Psicológico',
      'Relatório Multiprofissional',
      'Laudo Psicológico',
      'Parecer Psicológico',
    ]);
  });

  it('relatório: demanda, procedimento, análise e conclusão; laudo também tem referências', () => {
    expect(secoesDe('relatorio').map((s) => s.id)).toEqual([
      'demanda',
      'procedimento',
      'analise',
      'conclusao',
    ]);
    expect(secoesDe('laudo').map((s) => s.id)).toEqual([
      'demanda',
      'procedimento',
      'analise',
      'conclusao',
      'referencias',
    ]);
  });

  it('parecer não tem procedimento e tem referências', () => {
    expect(secoesDe('parecer').map((s) => s.id)).toEqual([
      'demanda',
      'analise',
      'conclusao',
      'referencias',
    ]);
  });

  it('multiprofissional: uma análise para cada profissional, com nome e categoria', () => {
    const s = secoesDe('relatorio_multiprofissional', [
      { nome: 'Carlos Fictício', categoria: 'Psiquiatra', registro: 'CRM 1' },
    ]);
    expect(s.map((x) => x.titulo)).toContain('Análise: Psicologia');
    expect(s.map((x) => x.titulo)).toContain('Análise: Carlos Fictício (Psiquiatra)');
  });

  it('só relatórios e laudo pedem devolutiva', () => {
    expect(ESPECIES_CFP.filter((e) => ESPECIES[e].devolutiva)).toEqual([
      'relatorio',
      'relatorio_multiprofissional',
      'laudo',
    ]);
  });
});

describe('checagens', () => {
  it('tudo preenchido: pode emitir', () => {
    for (const e of ESPECIES_CFP) expect(erros(preenchido(e)), e).toEqual([]);
  });

  it('campos obrigatórios vazios impedem', () => {
    const r = { ...preenchido('laudo'), finalidade: ' ', solicitante: '', validade: '' };
    r.secoes = { ...r.secoes, referencias: '' };
    const onde = erros(r).map((a) => a.onde);
    expect(onde).toEqual(
      expect.arrayContaining(['finalidade', 'solicitante', 'validade', 'referencias']),
    );
    expect(podeEmitir(conferir(r))).toBe(false);
  });

  it('declaração não pode ter sintoma nem diagnóstico', () => {
    const r = preenchido('declaracao');
    r.secoes = { acompanhamento: 'Compareceu por crise de ansiedade, CID F41.1, nos dias 01/10.' };
    const e = erros(r);
    expect(e).toHaveLength(1);
    expect(e[0]?.texto).toMatch(/art\. 9º/);
    expect(e[0]?.texto).toContain('ansiedade');
    expect(e[0]?.texto).toContain('f41.1');
  });

  it('declaração com dias e horários passa (sem falso alarme em palavras parecidas)', () => {
    const r = preenchido('declaracao');
    r.secoes = {
      acompanhamento:
        'Compareceu a atendimento psicológico de forma presencial, nos dias 01/10/2026, às 14h00 (50 minutos) e 08/10/2026. Teatro e absoluto não são termos clínicos.',
    };
    expect(erros(r)).toEqual([]);
  });

  it('atestado em texto corrido: parágrafo impede e o botão junta', () => {
    const r = preenchido('atestado');
    r.secoes = { condicoes: 'Primeira parte.\n\nSegunda parte.' };
    expect(erros(r).map((a) => a.onde)).toEqual(['condicoes']);
    expect(emTextoCorrido(r.secoes.condicoes as string)).toBe('Primeira parte. Segunda parte.');
  });

  it('atestado com CID só alerta', () => {
    const r = preenchido('atestado');
    r.secoes = { condicoes: 'Condição compatível com CID F43.' };
    expect(erros(r)).toEqual([]);
    expect(
      avisos(r)
        .map((a) => a.texto)
        .join(),
    ).toMatch(/CID/);
  });

  it('relatório com diagnóstico, primeira pessoa e fala literal: avisos', () => {
    const r = preenchido('relatorio');
    r.secoes = {
      ...r.secoes,
      analise: 'Eu observei que o diagnóstico mudou.',
      conclusao: 'Disse: "esta é uma fala inventada bem comprida para parecer literal".',
    };
    const t = avisos(r).map((a) => a.texto);
    expect(t.some((x) => /não produz diagnóstico/.test(x))).toBe(true);
    expect(t.some((x) => /terceira pessoa/.test(x))).toBe(true);
    expect(t.some((x) => /fala transcrita/.test(x))).toBe(true);
    expect(erros(r)).toEqual([]);
  });

  it('parecer exige qualificação; multiprofissional exige nome e categoria dos outros', () => {
    expect(erros({ ...preenchido('parecer'), qualificacao: '' }).map((a) => a.onde)).toEqual([
      'qualificacao',
    ]);
    const m = preenchido('relatorio_multiprofissional');
    expect(
      erros({ ...m, autores: [{ nome: '', categoria: '', registro: '' }] }).map((a) => a.onde),
    ).toContain('autores');
    expect(erros({ ...m, autores: [] }).map((a) => a.onde)).toContain('autores');
  });

  it('termos clínicos achados aparecem uma vez cada', () => {
    expect(termosClinicos('Depressão e depressão; TDAH.')).toEqual(['depressão', 'tdah']);
  });
});

describe('montagem do PDF', () => {
  it('identificação, seções na ordem e validade no último parágrafo', () => {
    const d = montarCfp(preenchido('laudo'), PRO, 'Santos/SP, 6 de novembro de 2026');
    expect(d.tipo).toBe('cfp');
    expect(d.titulo).toBe('Laudo Psicológico');
    expect(d.identificacao.map((i) => i.rotulo)).toEqual([
      'Nome',
      'Solicitante',
      'Finalidade',
      'Autora/autor',
    ]);
    expect(d.identificacao[1]?.valor).toBe('Escola Inventada (Instituição de ensino)');
    expect(d.secoes.map((s) => s.titulo)).toEqual([
      'Descrição da demanda',
      'Procedimento',
      'Análise',
      'Conclusão',
      'Referências',
    ]);
    expect(d.validade).toBe('Este documento tem validade de 6 meses, a contar da data de emissão.');
    expect(d.nota).toMatch(/sigiloso/);
  });

  it('atestado sai em uma linha só; declaração sem solicitante', () => {
    const a = preenchido('atestado');
    a.secoes = { condicoes: 'Uma.\nDuas.' };
    expect(montarCfp(a, PRO, '').secoes[0]?.texto).toBe('Uma. Duas.');
    const d = montarCfp(preenchido('declaracao'), PRO, '');
    expect(d.identificacao.map((i) => i.rotulo)).toEqual(['Nome', 'Finalidade']);
  });

  it('multiprofissional leva os autores para a assinatura', () => {
    const d = montarCfp(preenchido('relatorio_multiprofissional'), PRO, '');
    expect(d.autores).toEqual([{ nome: 'Carlos Fictício', categoria: 'Psiquiatra', registro: '' }]);
    expect(d.identificacao.at(-1)?.valor).toContain('Carlos Fictício, Psiquiatra');
  });
});

describe('declaração a partir das sessões', () => {
  const s = (data: string, presenca = 'presente', online = false) => ({
    data,
    hora_inicio: '14:00',
    duracao_min: 50,
    presenca,
    online,
  });

  it('lista os dias em que veio, com hora e duração, sem as faltas', () => {
    expect(
      textoDeclaracao([s('2026-10-08'), s('2026-10-01'), s('2026-10-15', 'falta')], 'Santos/SP'),
    ).toBe(
      'Compareceu a atendimento psicológico de forma presencial, em Santos/SP, nos dias 01/10/2026, às 14h00 (50 minutos) e 08/10/2026, às 14h00 (50 minutos).',
    );
  });

  it('online e sem sessões', () => {
    expect(textoDeclaracao([s('2026-10-01', 'presente', true)], null)).toMatch(
      /^Compareceu a atendimento psicológico de forma online, no dia 01\/10\/2026/,
    );
    expect(textoDeclaracao([], null)).toBe('');
  });
});

describe('IA', () => {
  it('só as seções com instrução vão para a IA; a entrada leva a ficha e os registros', () => {
    const [demanda] = secoesDe('relatorio');
    const ref = secoesDe('laudo').at(-1);
    expect(instrucaoIA('laudo', ref as never)).toBeNull();
    const instrucao = instrucaoIA('relatorio', demanda as never);
    expect(instrucao).toMatch(/Resolução CFP nº 06\/2019/);
    expect(instrucao).toMatch(/nunca invente/);
    const r = { ...preenchido('relatorio') };
    const entrada = entradaIA(r, demanda as never, {
      atendido: 'Paciente de Exemplo',
      idade: 30,
      profissao: null,
      escolaridade: null,
      planoTerapeutico: 'Plano inventado.',
      registros: 'Sessão de 01/10/2026:\nRegistro inventado.',
      quantasSessoes: 1,
      primeira: '2026-10-01',
      ultima: '2026-10-01',
    });
    expect(entrada).toContain('Finalidade: Acompanhamento escolar.');
    expect(entrada).toContain('Paciente de Exemplo, 30 anos');
    expect(entrada).toContain('Registro inventado.');
    expect(entrada).toContain('Plano inventado.');
    // As outras seções já escritas entram; a própria não.
    expect(entrada).toContain('Seções já escritas:');
    expect(entrada).not.toContain('Texto inventado da seção Descrição da demanda.');
  });
});
