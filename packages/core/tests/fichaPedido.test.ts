// Ficha do pedido de horário da agenda pública (ADR 0028, item 4). Só dados INVENTADOS.
import { describe, expect, it } from 'vitest';
import {
  conferirFicha,
  type EntradaFicha,
  horaFalada,
  idadeEm,
  linkWhatsAppPedido,
  MODELO_PADRAO,
  mensagemDoPedido,
  textoConsentimento,
} from '../src';

// CPF inventado com dígitos verificadores válidos.
const CPF = '529.982.247-25';
const base: EntradaFicha = {
  para: 'si',
  nome: '  Maria   Inventada Silva ',
  cpf: CPF,
  email: 'maria@example.com',
  celular: '(11) 98888-7777',
  consentiu: true,
};

describe('ficha do pedido', () => {
  it('aceita a ficha essencial e limpa os campos', () => {
    const r = conferirFicha(base, '2026-11-15');
    expect(r).toEqual({
      ok: true,
      pessoa: {
        nome: 'Maria Inventada Silva',
        cpf: '52998224725',
        email: 'maria@example.com',
        celular: '+5511988887777',
      },
      menor: null,
    });
  });

  it('mostra todos os erros juntos', () => {
    const r = conferirFicha(
      {
        para: 'si',
        nome: 'Maria',
        cpf: '111.111.111-11',
        email: 'x@',
        celular: '123',
        consentiu: false,
      },
      '2026-11-15',
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.erros).sort()).toEqual(['celular', 'consentiu', 'cpf', 'email', 'nome']);
  });

  it('menor de 18: dados do responsável mais nome e nascimento do menor', () => {
    const menor = { ...base, para: 'menor' as const, menorNome: 'João Inventado Silva' };
    expect(conferirFicha({ ...menor, menorNascimento: '2015-03-02' }, '2026-11-15')).toMatchObject({
      ok: true,
      menor: { nome: 'João Inventado Silva', nascimento: '2015-03-02' },
    });
    const adulto = conferirFicha({ ...menor, menorNascimento: '2008-11-15' }, '2026-11-15');
    expect(adulto.ok === false && adulto.erros.menorNascimento).toMatch(/18 anos ou mais/);
    const futuro = conferirFicha({ ...menor, menorNascimento: '2027-01-01' }, '2026-11-15');
    expect(futuro.ok === false && futuro.erros.menorNascimento).toMatch(/depois de hoje/);
    const sem = conferirFicha({ ...menor, menorNome: '', menorNascimento: '' }, '2026-11-15');
    expect(sem.ok === false && Object.keys(sem.erros).sort()).toEqual([
      'menorNascimento',
      'menorNome',
    ]);
  });

  it('idade completa no dia do aniversário', () => {
    expect(idadeEm('2008-11-15', '2026-11-14')).toBe(17);
    expect(idadeEm('2008-11-15', '2026-11-15')).toBe(18);
  });

  it('a mensagem do WhatsApp leva só nome, dia e hora (nunca CPF, e-mail ou valor)', () => {
    const t = mensagemDoPedido(MODELO_PADRAO, 'Maria Inventada Silva', '2026-11-24', 9 * 60);
    expect(t).toBe('Olá! Sou Maria. Gostaria de reservar o horário de terça-feira, 24/11, às 9h.');
    expect(t).not.toMatch(/529|example|R\$/);
    expect(horaFalada(20 * 60 + 30)).toBe('20h30');
    expect(linkWhatsAppPedido('5511988887777', 'Olá & até')).toBe(
      'https://wa.me/5511988887777?text=Ol%C3%A1%20%26%20at%C3%A9',
    );
  });

  it('o consentimento diz quem recebe, o CRP e o prazo de guarda', () => {
    const t = textoConsentimento({ nome: 'Ana Inventada', titulo: 'Psicóloga', crp: '06/000000' });
    expect(t).toContain('Ana Inventada, psicóloga (CRP 06/000000)');
    expect(t).toContain('5 anos');
    expect(t).toContain('6 meses');
    expect(
      textoConsentimento({ nome: 'Ana', titulo: 'Psicóloga', crp: '06/1', guardaMeses: 12 }),
    ).toContain('12 meses');
    expect(
      textoConsentimento({ nome: 'Ana', titulo: 'Psicóloga', crp: '06/1', guardaMeses: 99 }),
    ).toContain('6 meses');
  });
});

describe('calendário do horário reservado', () => {
  it('link do Google Agenda no horário de Brasília e .ics em UTC', async () => {
    const { linkGoogleAgenda, arquivoIcs } = await import('../src/fichaPedido');
    const l = new URL(linkGoogleAgenda('Sessão com Ana Inventada', '2026-11-24', 540, 50));
    expect(l.origin).toBe('https://calendar.google.com');
    expect(l.searchParams.get('dates')).toBe('20261124T090000/20261124T095000');
    expect(l.searchParams.get('ctz')).toBe('America/Sao_Paulo');
    const ics = arquivoIcs(
      'r1',
      'Sessão; com Ana',
      '2026-11-24',
      1410,
      50,
      new Date('2026-11-15T12:00:00Z'),
    );
    // 23h30 em Brasília = 02h30 UTC do dia seguinte.
    expect(ics).toContain('DTSTART:20261125T023000Z');
    expect(ics).toContain('DTEND:20261125T032000Z');
    expect(ics).toContain(String.raw`SUMMARY:Sessão\; com Ana`);
    expect(ics).toContain('\r\n');
  });
});
