// Perfil no Google (briefing 2, 06/11): os textos montados e a conferência das regras de
// publicidade. Só dados INVENTADOS.
import { deExpedienteAntigo } from '@psixia/core';
import { describe, expect, it } from 'vitest';
import type { DadosProfissional } from '../banco/profissional';
import {
  conferirPublicidade,
  type DadosDescricao,
  descricaoSugerida,
  entradaDaIA,
  fotosDa,
  horarioPorDia,
  horarioTexto,
  LIMITE_DESCRICAO,
  limitarDescricao,
  limparRespostaIA,
} from './perfilGoogle';

const profissional: DadosProfissional = {
  nome: 'Psicóloga Exemplo',
  crp: '06/123456',
  cpf: null,
  telefone: '(11) 90000-0000',
  email: null,
  cidade: 'São Paulo',
  uf: 'SP',
  cnpj: null,
  nascimento: null,
  logradouro: 'Rua Inventada',
  numero: '100',
  cep: null,
};

const dados = (extra: Partial<DadosDescricao> = {}): DadosDescricao => ({
  profissional,
  modalidade: 'ambos',
  temas: 'adultos, ansiedade e luto',
  servicos: ['adultos', 'online'],
  linkAgendamento: 'https://calendar.app.google/exemplo',
  ...extra,
});

const ids = (t: string) => conferirPublicidade(t, '06/123456').map((a) => a.id);

describe('Perfil no Google', () => {
  it('monta a descrição com nome, CRP, modalidade, temas e serviços, sem avisos', () => {
    const d = descricaoSugerida(dados());
    expect(d).toContain('Psicóloga Exemplo, psicóloga clínica, CRP 06/123456.');
    expect(d).toContain('presencial em São Paulo/SP e online');
    expect(d).toContain('Público e temas: adultos, ansiedade e luto.');
    expect(d).toContain('Serviços: psicoterapia individual para adultos, psicoterapia online.');
    expect(d).toContain('use o link de agendamento');
    expect(d.length).toBeLessThanOrEqual(LIMITE_DESCRICAO);
    expect(conferirPublicidade(d, '06/123456')).toEqual([]);
    // Só online: sem cidade; sem link: pede para ligar.
    const online = descricaoSugerida(dados({ modalidade: 'online', linkAgendamento: null }));
    expect(online).toContain('online, por videochamada');
    expect(online).not.toContain('São Paulo');
    expect(online).toContain('ligue ou mande uma mensagem');
  });

  it('sem os dados, deixa o espaço para completar', () => {
    const d = descricaoSugerida(
      dados({ profissional: null, modalidade: null, temas: null, servicos: [] }),
    );
    expect(d).toContain('[seu nome]');
    expect(d).toContain('[número do CRP]');
    expect(d).not.toContain('Serviços:');
  });

  it('confere as regras de publicidade do psicólogo', () => {
    const base = 'Psicóloga Exemplo, CRP 06/123456.';
    expect(ids(`${base} Cura da ansiedade em poucas sessões.`)).toContain('promessa');
    expect(ids(`${base} Garanto o sigilo das sessões.`)).toEqual([]);
    expect(ids(`${base} Garanto bons resultados.`)).toContain('promessa');
    expect(ids(`${base} Procura ajuda? Atendo adultos.`)).toEqual([]);
    expect(ids(`${base} Veja o depoimento de quem já passou por aqui.`)).toContain('depoimento');
    expect(ids(`${base} Primeira sessão grátis!`)).toContain('preco');
    expect(ids(`${base} Sessão por R$ 100.`)).toContain('preco');
    expect(ids(`${base} Valores acessíveis.`)).toContain('preco');
    expect(ids(`${base} A melhor psicóloga da cidade.`)).toContain('superlativo');
    expect(ids(`${base} Especialista em ansiedade.`)).toContain('especialista');
    expect(ids('Psicóloga Exemplo. Atendo adultos.')).toContain('crp');
    expect(ids(`${base} Atendo adultos 🙂`)).toContain('emoji');
    expect(ids(`${base} ${'a'.repeat(800)}`)).toContain('tamanho');
    expect(ids('  ')).toEqual(['vazio']);
  });

  it('o horário dia a dia, de segunda a domingo', () => {
    const e = deExpedienteAntigo({ dias: [1, 3, 5], de: '08:00', ate: '18:00' });
    expect(horarioPorDia(e)?.map((h) => h.dia)[0]).toBe('Segunda-feira');
    expect(horarioPorDia(e)?.at(-1)).toEqual({ dia: 'Domingo', horario: 'Fechado' });
    expect(horarioTexto(e)).toContain('Quarta-feira: 08:00 às 18:00\nQuinta-feira: Fechado');
    expect(horarioPorDia(null)).toBeNull();
    expect(horarioTexto(deExpedienteAntigo({ dias: [], de: '08:00', ate: '18:00' }))).toBeNull();
    // Vários períodos e pausa viram vários horários no mesmo dia; o que passa da meia-noite fica
    // no dia em que começa.
    const semana = Array.from(
      { length: 7 },
      () => [] as { de: string; ate: string; pausas?: { de: string; ate: string }[] }[],
    );
    semana[2] = [
      { de: '08:00', ate: '12:00', pausas: [{ de: '10:00', ate: '10:30' }] },
      { de: '20:00', ate: '02:00' },
    ];
    const h = { ...(e as NonNullable<typeof e>), semana };
    expect(horarioPorDia(h)?.[1]).toEqual({
      dia: 'Terça-feira',
      horario: '08:00 às 10:00, 10:30 às 12:00, 20:00 às 02:00',
    });
  });

  it('corta no fim da frase e limpa a resposta da IA', () => {
    const longo = `${'Frase curta e completa. '.repeat(40)}`;
    const cortado = limitarDescricao(longo);
    expect(cortado.length).toBeLessThanOrEqual(LIMITE_DESCRICAO);
    expect(cortado.endsWith('.')).toBe(true);
    expect(limparRespostaIA('Descrição: "Texto **bom**."')).toBe('Texto bom.');
  });

  it('a entrada da IA leva só os dados do perfil', () => {
    const e = entradaDaIA(dados());
    expect(e).toContain('Nome: Psicóloga Exemplo');
    expect(e).toContain('CRP: 06/123456');
    expect(e).toContain('Modalidade: presencial e online');
    expect(e).not.toContain('Rua Inventada');
    expect(e).not.toContain('90000');
  });

  it('quem atende só online não tem fotos do consultório no checklist', () => {
    expect(fotosDa('online').map((f) => f.id)).toEqual(['perfil', 'logo', 'capa']);
    expect(fotosDa('ambos')).toHaveLength(6);
  });
});
