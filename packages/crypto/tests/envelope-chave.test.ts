// Área do paciente (ADR 0029): a chave do paciente selada para a caixa da agenda (PSIXIA-K1).
import { describe, expect, it } from 'vitest';
import { novoParDeChaves, paraBase64, prontoCaixa } from '../src/caixa';
import {
  abrirChaveDaAgenda,
  novasChavesPaciente,
  PacoteInvalido,
  PREFIXO_CHAVE,
  selarChaveParaAgenda,
} from '../src/envelope';

describe('chave do paciente para a agenda', () => {
  it('ida e volta: só a caixa da agenda abre', async () => {
    await prontoCaixa();
    const agenda = novoParDeChaves();
    const outra = novoParDeChaves();
    const paciente = await novasChavesPaciente();
    const env = await selarChaveParaAgenda(paraBase64(agenda.publica), paciente.publica);
    expect(env.startsWith(`${PREFIXO_CHAVE}.`)).toBe(true);
    expect(env).not.toContain(paciente.publica);
    const c = await abrirChaveDaAgenda(agenda, env);
    expect(c.chave).toBe(paciente.publica);
    expect(c.tipo).toBe('chave');
    await expect(abrirChaveDaAgenda(outra, env)).rejects.toBeInstanceOf(PacoteInvalido);
  });

  it('recusa chave ruim e envelope alterado', async () => {
    await prontoCaixa();
    const agenda = novoParDeChaves();
    await expect(selarChaveParaAgenda(paraBase64(agenda.publica), 'curta')).rejects.toBeInstanceOf(
      PacoteInvalido,
    );
    const paciente = await novasChavesPaciente();
    const env = await selarChaveParaAgenda(paraBase64(agenda.publica), paciente.publica);
    const trocado = `${env.slice(0, -4)}${env.endsWith('AAAA') ? 'BBBB' : 'AAAA'}`;
    await expect(abrirChaveDaAgenda(agenda, trocado)).rejects.toBeInstanceOf(PacoteInvalido);
    await expect(abrirChaveDaAgenda(agenda, 'PSIXIA-P1.abc')).rejects.toBeInstanceOf(
      PacoteInvalido,
    );
  });
});
