import { describe, expect, it } from 'vitest';
import { AGENDA_URL, APP_NOVO, DOMINIO, noEnderecoAntigo, situacaoDaMudanca } from './endereco';

describe('endereço do Psixia', () => {
  it('antes da virada, nada muda', () => {
    expect(DOMINIO).toBeNull();
    expect(APP_NOVO).toBeNull();
    expect(AGENDA_URL).toBe('https://psixia-agenda.brunofelixf.workers.dev');
    expect(noEnderecoAntigo('psieasy-provas.brunofelixf.workers.dev')).toBe(false);
  });
  it('depois da virada, só o workers.dev é o endereço antigo', () => {
    expect(noEnderecoAntigo('psieasy-provas.brunofelixf.workers.dev', 'psixia.com.br')).toBe(true);
    expect(noEnderecoAntigo('psixia.com.br', 'psixia.com.br')).toBe(false);
    expect(noEnderecoAntigo('localhost', 'psixia.com.br')).toBe(false);
  });
  it('só oferece mudar com tudo salvo na nuvem', () => {
    const ok = { tipo: 'ok' };
    expect(situacaoDaMudanca(undefined, ok)).toBe('sem_nuvem');
    expect(situacaoDaMudanca({ ligada: false, pendentes: 0 }, ok)).toBe('sem_nuvem');
    expect(situacaoDaMudanca({ ligada: true, pendentes: 2 }, ok)).toBe('salvando');
    expect(situacaoDaMudanca({ ligada: true, pendentes: 0 }, { tipo: 'rodando' })).toBe('salvando');
    expect(situacaoDaMudanca({ ligada: true, pendentes: 0 }, { tipo: 'sem_internet' })).toBe(
      'parado',
    );
    expect(situacaoDaMudanca({ ligada: true, pendentes: 0 }, ok)).toBe('pronto');
    expect(situacaoDaMudanca({ ligada: true, pendentes: 0 }, { tipo: 'parado' })).toBe('pronto');
  });
});
