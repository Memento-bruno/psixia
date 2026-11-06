import { describe, expect, it } from 'vitest';
import {
  conviteProxima,
  diaPorExtenso,
  lembreteSessao,
  mensagemSessao,
  quandoSessao,
} from './avisoSessao';
import { linkEmail, linkWhatsApp } from './mensagens';

describe('aviso da sessão online', () => {
  it('escreve o dia por extenso', () => {
    expect(diaPorExtenso('2026-10-30')).toBe('sexta-feira, 30/10');
  });

  it('monta a mensagem com o primeiro nome, o horário, o link e quem assina', () => {
    expect(
      mensagemSessao({
        paciente: 'Ana Beatriz Lopes',
        data: '2026-11-02',
        hora: '14:00',
        link: 'https://meet.google.com/abc-defg-hij',
        profissional: 'Dra. Fulana',
      }),
    ).toBe(
      'Olá, Ana! Sua sessão online está marcada para segunda-feira, 02/11 às 14:00.\n' +
        'Link da chamada: https://meet.google.com/abc-defg-hij\nDra. Fulana',
    );
  });

  it('sem link ainda, avisa que ele vem depois', () => {
    expect(
      mensagemSessao({ paciente: 'Bia', data: '2026-11-02', hora: null, link: null }),
    ).toContain('Envio o link');
  });

  it('abre o WhatsApp só com os dígitos do número e o texto codificado', () => {
    expect(linkWhatsApp('+55 11 98888-7777', 'Oi & tchau')).toBe(
      'https://wa.me/5511988887777?text=Oi%20%26%20tchau',
    );
    expect(linkEmail('a@b.com', 'Sua sessão online', 'x')).toBe(
      'mailto:a@b.com?subject=Sua%20sess%C3%A3o%20online&body=x',
    );
  });
});

describe('lembrar no WhatsApp', () => {
  it('diz hoje, amanhã ou o dia por extenso', () => {
    expect(quandoSessao('2026-11-06', '2026-11-06')).toBe('hoje');
    expect(quandoSessao('2026-11-07', '2026-11-06')).toBe('amanhã, sábado, 07/11');
    expect(quandoSessao('2026-11-10', '2026-11-06')).toBe('terça-feira, 10/11');
    expect(quandoSessao('2027-01-01', '2026-12-31')).toBe('amanhã, sexta-feira, 01/01');
  });

  it('lembra a sessão com o horário, o link da online e quem assina', () => {
    expect(
      lembreteSessao({
        paciente: 'Ana Beatriz',
        data: '2026-11-07',
        hora: '14:00:00',
        link: 'https://meet.google.com/abc',
        profissional: 'Dra. Fulana',
        hoje: '2026-11-06',
      }),
    ).toBe(
      'Olá, Ana! Passando para lembrar da nossa sessão amanhã, sábado, 07/11, às 14:00.\n' +
        'Link da chamada: https://meet.google.com/abc\n' +
        'Se precisar remarcar, me avise o quanto antes.\n\nDra. Fulana',
    );
  });

  it('sem hora nem link, só o dia', () => {
    expect(
      lembreteSessao({
        paciente: 'Bia',
        data: '2026-11-06',
        hora: null,
        link: null,
        hoje: '2026-11-06',
      }),
    ).toBe(
      'Olá, Bia! Passando para lembrar da nossa sessão hoje.\nSe precisar remarcar, me avise o quanto antes.',
    );
  });

  it('sem sessão marcada, convida para a próxima', () => {
    expect(conviteProxima('Carla Dias', 'Dra. X')).toContain('Olá, Carla!');
    expect(conviteProxima('Carla Dias', 'Dra. X')).toMatch(/Dra\. X$/);
  });
});
