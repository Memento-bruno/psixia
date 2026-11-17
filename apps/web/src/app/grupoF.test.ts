// Grupo F (06/11): as contas puras da lista de espera, da confirmação, das autorizações do convênio,
// da guia TISS e do Kit WhatsApp Business. Só dados INVENTADOS.
import { createHash } from 'node:crypto';
import { deExpedienteAntigo } from '@psixia/core';
import { describe, expect, it } from 'vitest';
import type { Autorizacao } from '../banco/autorizacoes';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import type { Espera } from '../banco/listaEspera';
import type { DadosProfissional } from '../banco/profissional';
import type { CompromissoExterno } from '../nuvem/calendario';
import { convidadosDe } from '../nuvem/calendario';
import { pacienteDoCompromisso } from './agenda';
import { avisosDeAutorizacao, convenioDaSessao, usoDasAutorizacoes } from './autorizacoes';
import { sessaoDoDia, textoConfirmacao } from './confirmacao';
import { expedienteTexto, textosDoKit } from './kitWhatsApp';
import {
  celularWhatsApp,
  combina,
  horariosLivres,
  preferenciaTexto,
  sugestoes,
  textoAvisoEspera,
  turnoDe,
} from './listaEspera';
import { conferirLote, guiasDoPeriodo, type LoteTiss, latin1, md5, montarLoteTiss } from './tiss';
import { aplicarVariaveisSessao, CHAVES_SESSAO, valoresDoConsultorio } from './variaveisSessao';

let n = 0;
const sessao = (data: string, hora: string | null, extra: Partial<SessaoResumo> = {}) =>
  ({
    id: `s${n++}`,
    data,
    hora_inicio: hora,
    presenca: null,
    paga: null,
    valor_centavos: 15000,
    ...extra,
  }) as SessaoResumo;
const paciente = (
  nome: string,
  sessoes: SessaoResumo[],
  extra: Partial<PacienteLista> = {},
): PacienteLista => ({
  id: nome,
  codigo: 'P1',
  nome,
  cpf: null,
  status: 'ativo',
  nascimento: null,
  alertas: [],
  sessoes,
  ...extra,
});
const espera = (id: string, extra: Partial<Espera> = {}): Espera => ({
  id,
  pacienteId: null,
  nome: `Pessoa ${id}`,
  celular: null,
  email: null,
  dias: [],
  turnos: [],
  prioridade: 'normal',
  observacao: null,
  entrada: '2026-10-01',
  avisadoEm: null,
  resolvidoEm: null,
  ...extra,
});

describe('lista de espera', () => {
  it('turnos e preferências', () => {
    expect(turnoDe('08:00')).toBe('manha');
    expect(turnoDe('12:00')).toBe('tarde');
    expect(turnoDe('18:00')).toBe('noite');
    // 2026-11-09 é segunda.
    const e = espera('a', { dias: [1, 3], turnos: ['tarde'] });
    expect(combina(e, '2026-11-09', '14:00')).toBe(true);
    expect(combina(e, '2026-11-09', '09:00')).toBe(false);
    expect(combina(e, '2026-11-10', '14:00')).toBe(false);
    expect(combina(espera('b'), '2026-11-15', '20:00')).toBe(true);
    expect(preferenciaTexto(e)).toBe('seg, qua · tarde');
    expect(preferenciaTexto(espera('b'))).toBe('qualquer dia e horário');
  });

  it('sugere na ordem de chamar e deixa de fora quem já saiu', () => {
    const lista = [
      espera('normal-antiga', { entrada: '2026-09-01' }),
      espera('alta-nova', { prioridade: 'alta', entrada: '2026-11-01' }),
      espera('baixa', { prioridade: 'baixa', entrada: '2026-01-01' }),
      espera('saiu', { prioridade: 'alta', resolvidoEm: '2026-11-02' }),
      espera('so-manha', { prioridade: 'alta', turnos: ['manha'] }),
    ];
    expect(sugestoes(lista, '2026-11-09', '15:00').map((e) => e.id)).toEqual([
      'alta-nova',
      'normal-antiga',
      'baixa',
    ]);
  });

  it('horários livres dentro do atendimento', () => {
    const pacientes = [
      paciente('Ana Teste', [
        sessao('2026-11-09', '09:00'),
        // A falta justificada libera o horário.
        sessao('2026-11-09', '10:00', { presenca: 'falta_justificada' }),
      ]),
    ];
    const ocupado: CompromissoExterno = {
      id: 'g/1',
      titulo: 'Dentista',
      inicio: '2026-11-09T11:30',
      fim: '2026-11-09T12:00',
      diaInteiro: false,
      conta: 'Google',
      agenda: 'Pessoal',
      livre: false,
      agendaId: 'g',
      eventoId: '1',
      podeCancelar: true,
    };
    // O expediente antigo migrado acha os mesmos horários de antes.
    const exp = deExpedienteAntigo({ dias: [1, 2, 3, 4, 5], de: '08:00', ate: '13:00' });
    expect(horariosLivres(pacientes, [ocupado], exp, '2026-11-09', '2026-11-01')).toEqual([
      '08:00',
      '10:00',
      '12:00',
    ]);
    // Hoje, só o que ainda vem.
    expect(horariosLivres(pacientes, [], exp, '2026-11-09', '2026-11-09', 10 * 60)).toEqual([
      '11:00',
      '12:00',
    ]);
    // Sem horário de atendimento, domingo, feriado ou dia que passou: nada.
    expect(horariosLivres(pacientes, [], null, '2026-11-09', '2026-11-01')).toEqual([]);
    expect(horariosLivres([], [], exp, '2026-11-08', '2026-11-01')).toEqual([]);
    expect(horariosLivres([], [], exp, '2026-11-20', '2026-11-01')).toEqual([]);
    expect(horariosLivres([], [], exp, '2026-11-09', '2026-11-10')).toEqual([]);
  });

  it('aviso pronto, sem nada clínico nem preço', () => {
    const t = textoAvisoEspera({
      nome: 'Maria Souza',
      data: '2026-11-09',
      hora: '14:00',
      profissional: 'Dra. Exemplo',
    });
    expect(t).toContain('Olá, Maria!');
    expect(t).toContain('segunda-feira, 09/11 às 14:00');
    expect(t.endsWith('Dra. Exemplo')).toBe(true);
    expect(t).not.toMatch(/R\$|valor|preço/i);
  });

  it('celular para o WhatsApp: o da lista ou o do cadastro', () => {
    expect(celularWhatsApp({ celular: '(11) 98888-7777', pacienteId: null }, [])).toBe(
      '+5511988887777',
    );
    expect(celularWhatsApp({ celular: '123', pacienteId: null }, [])).toBeNull();
    expect(
      celularWhatsApp({ celular: null, pacienteId: 'Ana' }, [
        paciente('Ana', [], { celular: '+5511900000000' }),
      ]),
    ).toBe('+5511900000000');
  });
});

describe('confirmação da sessão', () => {
  it('texto pronto de confirmação', () => {
    const t = textoConfirmacao({
      paciente: 'João Exemplo',
      data: '2026-11-07',
      hora: '14:00',
      online: true,
      profissional: 'Dra. Exemplo',
      hoje: '2026-11-06',
      amanha: '2026-11-07',
    });
    expect(t).toBe(
      'Olá, João! Tudo bem?\nPosso confirmar nossa sessão online amanhã (sábado, 07/11) às 14:00?\nResponda SIM para confirmar ou me avise se precisar remarcar.\n\nDra. Exemplo',
    );
    expect(
      textoConfirmacao({ paciente: 'João', data: '2026-11-12', hora: null, hoje: '2026-11-06' }),
    ).toContain('nossa sessão de quinta-feira, 12/11?');
  });

  it('a sessão de amanhã a confirmar', () => {
    const p = paciente('Ana', [
      sessao('2026-11-07', '16:00'),
      sessao('2026-11-07', '09:00'),
      sessao('2026-11-07', '08:00', { presenca: 'presente' }),
    ]);
    expect(sessaoDoDia(p, '2026-11-07')?.hora_inicio).toBe('09:00');
    expect(sessaoDoDia(p, '2026-11-08')).toBeNull();
  });
});

describe('agendamento pelo paciente', () => {
  it('{link_agendamento} está na lista única de variáveis', () => {
    expect(CHAVES_SESSAO).toContain('link_agendamento');
    expect(
      aplicarVariaveisSessao(
        'Marque aqui: {link_agendamento}',
        valoresDoConsultorio({ linkAgendamento: 'https://calendar.app.google/x' }),
      ),
    ).toBe('Marque aqui: https://calendar.app.google/x');
  });

  it('acha o paciente do compromisso pelo e-mail ou pelo nome completo', () => {
    const pacientes = [
      paciente('Ana Beatriz Lopes', [], { email: 'ana@exemplo.com' }),
      paciente('Bruno Exemplo Silva', []),
      paciente('Carla Teste', []),
    ];
    const convidados = convidadosDe([
      { email: 'eu@exemplo.com', self: true },
      { email: 'ANA@exemplo.com', displayName: 'Ana' },
    ]);
    expect(convidados).toEqual([{ email: 'ana@exemplo.com', nome: 'Ana' }]);
    expect(pacienteDoCompromisso({ titulo: 'Sessão', convidados }, pacientes)).toMatchObject({
      paciente: { nome: 'Ana Beatriz Lopes' },
      por: 'email',
    });
    expect(
      pacienteDoCompromisso({ titulo: 'Sessão com Bruno Exemplo Silva' }, pacientes),
    ).toMatchObject({ paciente: { nome: 'Bruno Exemplo Silva' }, por: 'nome' });
    expect(pacienteDoCompromisso({ titulo: 'Carla' }, pacientes)).toBeNull();
  });
});

const autorizacao = (extra: Partial<Autorizacao> = {}): Autorizacao => ({
  id: 'a1',
  pacienteId: 'Ana',
  convenioId: 'c1',
  numeroGuia: '555',
  senha: null,
  carteira: '0001',
  sessoesAutorizadas: 4,
  inicio: '2026-10-01',
  validade: '2026-12-31',
  codigoProcedimento: '50000470',
  valorCentavos: 9000,
  observacao: null,
  ...extra,
});

describe('autorizações do convênio', () => {
  it('o convênio da sessão', () => {
    expect(convenioDaSessao({ tipo: null, convenio_id: null }, { convenio_id: 'c1' })).toBe('c1');
    expect(convenioDaSessao({ tipo: 'particular', convenio_id: null }, { convenio_id: 'c1' })).toBe(
      null,
    );
    expect(convenioDaSessao({ tipo: 'convenio', convenio_id: 'c2' }, { convenio_id: 'c1' })).toBe(
      'c2',
    );
  });

  it('as sessões gastam as autorizações em ordem, e o aviso aparece', () => {
    const p = paciente(
      'Ana',
      [
        sessao('2026-09-20', '10:00', { presenca: 'presente' }), // antes de valer
        sessao('2026-10-05', '10:00', { presenca: 'presente' }),
        sessao('2026-10-12', '10:00', { presenca: 'falta' }), // falta não gasta
        sessao('2026-10-19', '10:00', { presenca: 'presente' }),
        sessao('2026-10-26', '10:00', { presenca: 'presente', tipo: 'particular' }), // particular
        sessao('2026-11-02', '10:00', { presenca: 'presente' }),
        sessao('2026-11-09', '10:00'), // agendada
      ],
      { convenio_id: 'c1' },
    );
    const [u] = usoDasAutorizacoes([autorizacao()], [p], '2026-11-06');
    expect(u).toMatchObject({ usadas: 3, restantes: 1, agendadas: 1, situacao: 'acabando' });
    expect(u?.aviso).toBe('Falta 1 sessão para acabar a autorização.');

    // Duas autorizações: a segunda só começa a gastar quando a primeira acaba.
    const usos = usoDasAutorizacoes(
      [
        autorizacao({ sessoesAutorizadas: 2 }),
        autorizacao({ id: 'a2', inicio: '2026-10-15', numeroGuia: '556' }),
      ],
      [p],
      '2026-11-06',
    );
    expect(usos.map((x) => [x.usadas, x.situacao])).toEqual([
      [2, 'esgotada'],
      [1, 'ok'],
    ]);
    // O aviso da esgotada não aparece: a autorização nova do paciente está em dia.
    expect(avisosDeAutorizacao(usos)).toEqual([]);
  });

  it('vencida e vencendo', () => {
    const p = paciente('Ana', [], { convenio_id: 'c1' });
    const [vencida] = usoDasAutorizacoes([autorizacao()], [p], '2027-01-02');
    expect(vencida?.situacao).toBe('vencida');
    const [vencendo] = usoDasAutorizacoes([autorizacao()], [p], '2026-12-28');
    expect(vencendo).toMatchObject({ situacao: 'vencendo', aviso: 'Vence em 3 dias.' });
  });
});

describe('guia TISS', () => {
  it('MD5 igual ao do Node', () => {
    expect(md5(latin1(''))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5(latin1('abc'))).toBe('900150983cd24fb0d6963f7d28e17f72');
    // Todos os tamanhos até 300 bytes (passa pelas bordas de 55, 56 e 64 do enchimento).
    let semente = 7;
    for (let tamanho = 0; tamanho <= 300; tamanho++) {
      const bytes = Uint8Array.from({ length: tamanho }, () => {
        semente = (semente * 1103515245 + 12345) % 2 ** 31;
        return semente & 0xff;
      });
      expect(md5(bytes)).toBe(createHash('md5').update(bytes).digest('hex'));
    }
  });

  const lote = (extra: Partial<LoteTiss> = {}): LoteTiss => ({
    numeroLote: '202610',
    data: '2026-11-06',
    hora: '10:00:00',
    registroAns: '123456',
    codigoPrestador: '9876',
    profissional: { nome: 'Psicóloga Exemplo', crp: '06/123456', uf: 'SP' },
    guias: [
      {
        numeroGuiaPrestador: '202610001',
        numeroGuiaOperadora: '555',
        carteira: '0001',
        data: '2026-10-05',
        tipoConsulta: '1',
        codigoProcedimento: '50000470',
        valorCentavos: 9000,
        paciente: 'Ana',
      },
    ],
    ...extra,
  });

  it('confere o que falta antes de gerar', () => {
    expect(conferirLote(lote())).toEqual([]);
    const erros = conferirLote(
      lote({
        registroAns: '12',
        codigoPrestador: '',
        profissional: { nome: '', crp: '', uf: '' },
        guias: [
          {
            numeroGuiaPrestador: '1',
            numeroGuiaOperadora: null,
            carteira: '',
            data: '2026-10-05',
            tipoConsulta: '2',
            codigoProcedimento: '1',
            valorCentavos: 100,
            paciente: 'Ana',
          },
        ],
      }),
    );
    expect(erros).toHaveLength(7);
    expect(erros.join(' ')).toContain('Ana, 05/10/2026: falta o número da carteirinha');
  });

  it('monta o lote em ISO-8859-1 com o hash do epílogo', () => {
    const { xml, bytes, hash } = montarLoteTiss(lote());
    expect(xml.startsWith('<?xml version="1.0" encoding="ISO-8859-1"?>')).toBe(true);
    expect(xml).toContain('<ans:Padrao>4.03.00</ans:Padrao>');
    expect(xml).toContain(
      '<ans:numeroConselhoProfissional>123456</ans:numeroConselhoProfissional>',
    );
    expect(xml).toContain('<ans:UF>35</ans:UF>');
    expect(xml).toContain('<ans:CBOS>251510</ans:CBOS>');
    expect(xml).toContain('<ans:valorProcedimento>90.00</ans:valorProcedimento>');
    expect(xml).toContain(`<ans:hash>${hash}</ans:hash>`);
    // O nome do paciente não vai no arquivo (só a carteirinha).
    expect(xml).not.toContain('Ana');
    // "ó" vira um byte só (ISO-8859-1).
    expect(bytes.length).toBe(xml.length);
    expect(bytes.includes(0xf3)).toBe(true);
    // O hash é o MD5 dos valores dos campos, na ordem.
    const valores = [...xml.matchAll(/>([^<>\s][^<>]*)<\/ans:(?!hash)/g)].map((m) => m[1]).join('');
    expect(hash).toBe(md5(latin1(valores)));
    // Cada abertura tem o seu fechamento.
    const abre = [...xml.matchAll(/<ans:(\w+)>/g)].map((m) => m[1]);
    const fecha = [...xml.matchAll(/<\/ans:(\w+)>/g)].map((m) => m[1]);
    expect(abre.sort()).toEqual(fecha.filter((x) => x !== 'mensagemTISS').sort());
  });

  it('uma guia por sessão em que veio, no mês, numerada no lote', () => {
    const p = paciente(
      'Ana',
      [
        sessao('2026-09-28', '10:00', { presenca: 'presente' }),
        sessao('2026-10-05', '10:00', { presenca: 'presente', id: 'x1' }),
        sessao('2026-10-12', '10:00', { presenca: 'falta' }),
        sessao('2026-11-02', '10:00', { presenca: 'presente' }),
      ],
      { convenio_id: 'c1' },
    );
    const usos = usoDasAutorizacoes([autorizacao({ inicio: '2026-09-01' })], [p], '2026-11-06');
    const guias = guiasDoPeriodo(usos, [p], 'c1', '2026-10-01', '2026-10-31', '7');
    expect(guias).toEqual([
      {
        numeroGuiaPrestador: '7001',
        numeroGuiaOperadora: '555',
        carteira: '0001',
        data: '2026-10-05',
        tipoConsulta: '2',
        codigoProcedimento: '50000470',
        valorCentavos: 9000,
        paciente: 'Ana',
      },
    ]);
    expect(guiasDoPeriodo(usos, [p], 'outro', '2026-10-01', '2026-10-31', '7')).toEqual([]);
  });
});

describe('Kit WhatsApp Business', () => {
  const profissional: DadosProfissional = {
    nome: 'Psicóloga Exemplo',
    crp: '06/123456',
    cpf: null,
    telefone: null,
    email: null,
    cidade: 'São Paulo',
    uf: 'SP',
    cnpj: null,
    nascimento: null,
    logradouro: 'Rua Inventada',
    numero: '100',
    cep: null,
  };

  it('horário por extenso', () => {
    expect(
      expedienteTexto(deExpedienteAntigo({ dias: [1, 2, 3, 4, 5], de: '08:00', ate: '18:00' })),
    ).toBe('segunda a sexta, das 08:00 às 18:00');
    expect(expedienteTexto(deExpedienteAntigo({ dias: [1, 3], de: '08:00', ate: '12:00' }))).toBe(
      'segunda e quarta, das 08:00 às 12:00',
    );
    expect(expedienteTexto(null)).toBeNull();
  });

  it('usa os dados profissionais, sem preço como propaganda', () => {
    const textos = textosDoKit({
      profissional,
      linkAgendamento: 'https://calendar.app.google/x',
      chavePix: 'consultorio@exemplo.com',
      horario: deExpedienteAntigo({ dias: [1, 2, 3, 4, 5], de: '08:00', ate: '18:00' }),
    });
    expect(textos.map((t) => t.atalho).filter(Boolean)).toEqual([
      'valores',
      'endereco',
      'online',
      'remarcar',
      'pix',
    ]);
    const por = (id: string) => textos.find((t) => t.id === id)?.texto ?? '';
    expect(por('saudacao')).toContain('Psicóloga Exemplo, psicóloga (CRP 06/123456)');
    expect(por('saudacao')).toContain('https://calendar.app.google/x');
    expect(por('endereco')).toContain('Rua Inventada, 100 – São Paulo/SP');
    expect(por('pix')).toContain('consultorio@exemplo.com');
    expect(por('valores')).not.toMatch(/R\$|\d/);
    // Sem os dados, o texto mostra o espaço para completar.
    const vazio = textosDoKit({
      profissional: null,
      linkAgendamento: null,
      chavePix: null,
      horario: null,
    });
    expect(vazio.find((t) => t.id === 'pix')?.texto).toContain('[sua chave Pix]');
    expect(vazio.find((t) => t.id === 'endereco')?.texto).toContain('[endereço do consultório]');
  });
});
