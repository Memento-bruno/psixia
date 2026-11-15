// Área do paciente (ADR 0029): envelope selado para a chave do paciente.
import { describe, expect, it } from 'vitest';
import {
  abrirParaPaciente,
  chavePublicaValida,
  LIMITE_ENVELOPE_CAIXA,
  novasChavesPaciente,
  PacoteInvalido,
  PREFIXO_PACIENTE,
  selarParaPaciente,
} from '../src/envelope';

// Pedido INVENTADO, como o app libera para o paciente.
const DADOS = {
  tipo: 'pedido',
  pedido: { titulo: 'Inventário de ansiedade', para: 'Maria', de: 'Ana Souza' },
};

describe('envelope para o paciente', () => {
  it('ida e volta: só a chave do paciente abre', async () => {
    const paciente = await novasChavesPaciente();
    const envelope = await selarParaPaciente(paciente.publica, DADOS);
    expect(envelope.startsWith(`${PREFIXO_PACIENTE}.`)).toBe(true);
    expect(envelope).not.toContain('ansiedade');
    expect(envelope).not.toContain('Maria');
    const aberto = await abrirParaPaciente(paciente, envelope);
    expect(aberto.dados).toEqual(DADOS);
    expect(aberto.v).toBe(1);
    expect(aberto.envio).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it('outra pessoa não abre', async () => {
    const paciente = await novasChavesPaciente();
    const outro = await novasChavesPaciente();
    const envelope = await selarParaPaciente(paciente.publica, DADOS);
    await expect(abrirParaPaciente(outro, envelope)).rejects.toBeInstanceOf(PacoteInvalido);
  });

  it('cada envio sai diferente', async () => {
    const paciente = await novasChavesPaciente();
    const a = await selarParaPaciente(paciente.publica, DADOS);
    const b = await selarParaPaciente(paciente.publica, DADOS);
    expect(a).not.toBe(b);
  });

  it('um caractere trocado, cortado ou sem prefixo é recusado', async () => {
    const paciente = await novasChavesPaciente();
    const envelope = await selarParaPaciente(paciente.publica, DADOS);
    const i = envelope.length - 10;
    const trocado =
      envelope.slice(0, i) + (envelope[i] === 'A' ? 'B' : 'A') + envelope.slice(i + 1);
    await expect(abrirParaPaciente(paciente, trocado)).rejects.toBeInstanceOf(PacoteInvalido);
    await expect(abrirParaPaciente(paciente, envelope.slice(0, -20))).rejects.toBeInstanceOf(
      PacoteInvalido,
    );
    await expect(
      abrirParaPaciente(paciente, envelope.replace(PREFIXO_PACIENTE, 'PSIXIA-R1')),
    ).rejects.toBeInstanceOf(PacoteInvalido);
  });

  it('chave inválida não sela', async () => {
    expect(await chavePublicaValida('abc')).toBe(false);
    expect(await chavePublicaValida(null)).toBe(false);
    expect(await chavePublicaValida('A'.repeat(43))).toBe(true);
    await expect(selarParaPaciente('não-é-chave', DADOS)).rejects.toBeInstanceOf(PacoteInvalido);
  });

  it('respeita o limite da caixa de passagem', async () => {
    const paciente = await novasChavesPaciente();
    // Texto que não comprime (aleatório): passa do limite.
    const ruido = Array.from({ length: LIMITE_ENVELOPE_CAIXA }, () =>
      String.fromCharCode(33 + Math.floor(Math.random() * 90)),
    ).join('');
    await expect(selarParaPaciente(paciente.publica, { ruido })).rejects.toBeInstanceOf(
      PacoteInvalido,
    );
    await expect(
      abrirParaPaciente(paciente, `${PREFIXO_PACIENTE}.${'A'.repeat(LIMITE_ENVELOPE_CAIXA)}`),
    ).rejects.toBeInstanceOf(PacoteInvalido);
  });
});
