import { describe, expect, it } from 'vitest';
import { linkEmailSuporte, textoSuporte } from './suporte';

const INFO = {
  versao: '2.0.0-beta+abc1234 (2026-10-23)',
  navegador: 'Chrome 141 no Android',
  instalado: true,
  tela: '412×915',
  pacientes: 749,
  sessoes: 1995,
  sincronizacao: {
    ligada: true,
    provedor: 'google',
    ultima: '2026-10-23T10:00:00.000Z',
    pendentes: 0,
    conflitos: 1,
    aparelhos: 2,
  },
  armazenamento: { persistente: true, usadoMb: 42 },
  agora: new Date('2026-10-23T11:00:00Z'),
};

describe('texto para o suporte', () => {
  it('traz versão, contagens e sincronização', () => {
    const t = textoSuporte(INFO);
    expect(t).toContain('Versão: 2.0.0-beta+abc1234');
    expect(t).toContain('Pacientes: 749 · Sessões: 1995');
    expect(t).toContain('ligada (google)');
    expect(t).toContain('1 conflito(s)');
    expect(t).toContain('Usado: 42 MB');
  });

  it('desligada e sem informação de armazenamento', () => {
    const t = textoSuporte({
      ...INFO,
      sincronizacao: { ...INFO.sincronizacao, ligada: false },
      armazenamento: { persistente: null, usadoMb: null },
    });
    expect(t).toContain('Sincronização: desligada');
    expect(t).toContain('Armazenamento protegido: não informado');
  });

  it('o e-mail leva o texto no corpo, codificado', () => {
    const link = linkEmailSuporte('Pacientes: 1');
    expect(
      link.startsWith('mailto:psixia.app@gmail.com?subject=Ajuda%20com%20o%20Psixia&body='),
    ).toBe(true);
    expect(decodeURIComponent(link.split('body=')[1] as string)).toContain('Pacientes: 1');
  });
});
