import { describe, expect, it } from 'vitest';
import {
  avisoDePrivacidade,
  biosModelo,
  cartaDestino,
  checklistDivulgacao,
  paraTexto,
  perguntaAntesDeApagar,
  registroDeOperacoes,
  respostaAoPedido,
  situacaoEpsi,
} from './conformidade';

const ana = { nome: 'Ana Fictícia', crp: '06/000001', email: 'ana@example.com' };

describe('textos da conformidade', () => {
  it('a pergunta antes de apagar só ganha o aviso quando há guarda', () => {
    expect(perguntaAntesDeApagar('Apagar?', [])).toBe('Apagar?');
    const t = perguntaAntesDeApagar('Apagar?', [
      { nome: 'Bia', ultimoRegistro: '2026-10-01', guardaAte: '2031-10-01' },
    ]);
    expect(t).toMatch(/^Apagar\?/);
    expect(t).toContain('guardar até 01/10/2031');
    expect(t).toContain('5 anos');
    expect(t).toMatch(/Confirma mesmo assim\?$/);
  });

  it('responde ao pedido de exclusão com as duas datas', () => {
    const t = respostaAoPedido(
      'Carla Souza',
      { pedidoEm: '2026-11-01', aPartirDe: '2030-03-10' },
      ana,
    );
    expect(t).toMatch(/^Olá, Carla\./);
    expect(t).toContain('01/11/2026');
    expect(t).toContain('A partir de 10/03/2030');
    expect(t).toContain('CRP 06/000001');
  });

  it('situação do e-Psi', () => {
    expect(situacaoEpsi(null, '2026-11-06')).toBe('sem');
    expect(situacaoEpsi({ numero: '1', validade: null }, '2026-11-06')).toBe('ok');
    expect(situacaoEpsi({ numero: '1', validade: '2026-11-05' }, '2026-11-06')).toBe('vencido');
    expect(situacaoEpsi({ numero: '1', validade: '2026-12-01' }, '2026-11-06')).toBe('vencendo');
    expect(situacaoEpsi({ numero: '1', validade: '2027-06-01' }, '2026-11-06')).toBe('ok');
  });

  it('o registro de operações muda com o que está ligado', () => {
    const sem = paraTexto(
      'Registro',
      registroDeOperacoes(ana, {
        nuvem: null,
        agendaGoogle: false,
        agendaOutlook: false,
        whatsappApi: false,
      }),
    );
    expect(sem).toContain('Sincronização desligada');
    expect(sem).not.toContain('Meta');
    const com = paraTexto(
      'Registro',
      registroDeOperacoes(ana, {
        nuvem: 'google',
        agendaGoogle: true,
        agendaOutlook: false,
        whatsappApi: true,
        agendaPublica: { guardaMeses: 6 },
      }),
    );
    expect(sem).not.toContain('Pedidos de horário');
    expect(com).toContain('Pedidos de horário (agenda pública)');
    expect(com).toContain('6 meses');
    expect(com).toContain('Google Drive');
    expect(com).toContain('agenda "Psixia" da conta Google');
    expect(com).toContain('API oficial da Meta');
  });

  it('aviso de privacidade e carta trazem quem é quem e a verdade sobre o acesso', () => {
    expect(paraTexto('Aviso', avisoDePrivacidade(ana))).toContain('ana@example.com');
    const carta = paraTexto(
      'Carta',
      cartaDestino(
        ana,
        { nome: 'Bea Colega', crp: '06/000002', telefone: null, email: null },
        'Google',
      ),
    );
    expect(carta).toContain('Bea Colega, CRP 06/000002');
    expect(carta).toContain('minha conta Google');
    expect(carta).toContain('nem chave reserva');
  });

  it('divulgação: confere nome e CRP; bios respeitam o limite', () => {
    expect(checklistDivulgacao({ nome: 'Ana', crp: '' })[0]?.ok).toBe(false);
    expect(checklistDivulgacao(ana)[0]?.ok).toBe(true);
    const bios = biosModelo({ ...ana, cidade: 'Campinas', uf: 'SP' }, true);
    for (const b of bios) {
      expect(b.texto.length).toBeLessThanOrEqual(b.limite);
      expect(b.texto).toContain('CRP 06/000001');
      expect(b.texto).not.toMatch(/R\$|grátis|desconto/i);
    }
    expect(bios[0]?.texto).toContain('Presencial em Campinas/SP e online');
  });

  it('bio e textos respeitam o gênero e o título escolhidos', () => {
    const fem = biosModelo(ana, false);
    expect(fem[0]?.texto).toContain('Psicóloga · CRP');
    const masc = biosModelo({ ...ana, genero: 'm' }, false);
    expect(masc[0]?.texto).toContain('Psicólogo · CRP');
    expect(masc[1]?.texto).toContain('psicólogo (CRP');
    expect(masc.map((b) => b.texto).join()).not.toMatch(/psicóloga/i);
    const psi = biosModelo({ ...ana, genero: 'n', titulo: 'Psi' }, false);
    expect(psi[0]?.texto).toContain('Psi · CRP');
    const aviso = JSON.stringify(avisoDePrivacidade({ ...ana, genero: 'm' }));
    expect(aviso).not.toMatch(/psicóloga/i);
    const resposta = respostaAoPedido(
      'João Silva',
      { pedidoEm: '2026-11-01', aPartirDe: '2031-11-01' },
      { ...ana, genero: 'm' },
    );
    expect(resposta).toContain('Psicólogo · CRP');
  });
});
