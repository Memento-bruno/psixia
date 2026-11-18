// Agenda pública no aparelho (ADR 0028, fase 3): as chaves privadas nunca saem do banco, a
// assinatura confere com a chave pública que vai ao servidor, os links por canal e a publicação
// montada só com começo e fim do que ocupa. Só dados INVENTADOS.

import { deBase64Url, fraseAssinada, REGRAS_RESERVA_PADRAO } from '@psixia/core';
import { assinaturaConfere, deBase64, paraBase64, prontoCaixa, selar } from '@psixia/crypto/caixa';
import { aplicarMigracoes, type Banco, valor } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { beforeAll, describe, expect, it } from 'vitest';
import { montarPublicacao, ocupadosDe } from '../app/publicacaoAgenda';
import type { CompromissoExterno } from '../nuvem/calendario';
import {
  assinarPedidoAgenda,
  CHAVE_AGENDA_PUBLICA,
  criarLinkAgenda,
  esquecerAgendaPublica,
  mudarLinkAgenda,
  obterAgendaPublica,
  prepararAgendaPublica,
  receberPedidosAgenda,
  salvarAgendaPublica,
} from './agendaPublica';
import type { PacienteLista } from './consultas';
import { ErroValidacao } from './pacientes';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

beforeAll(async () => {
  await prontoCaixa();
});

describe('configuração e chaves da agenda pública', () => {
  it('guarda as chaves privadas no banco cifrado e nunca as devolve para a tela', async () => {
    const b = novo();
    const c = await prepararAgendaPublica(b, 'ana-inventada', 'Psicóloga');
    expect(c.apelido).toBe('ana-inventada');
    expect(c.links).toEqual([expect.objectContaining({ id: 'principal', ativo: true })]);
    expect(JSON.stringify(c)).not.toMatch(/privada/);
    expect(JSON.stringify(obterAgendaPublica(b))).not.toMatch(/privada/);
    const guardado = valor<string>(b, 'SELECT valor FROM configuracoes WHERE chave = ?', [
      CHAVE_AGENDA_PUBLICA,
    ]);
    expect(guardado).toMatch(/privadaAssinatura/);
    // Preparar de novo com o mesmo apelido (o servidor falhou) reaproveita as chaves.
    const outra = await prepararAgendaPublica(b, 'ana-inventada', 'Psicóloga');
    expect(outra.chaveAssinatura).toBe(c.chaveAssinatura);
  });

  it('recusa apelido inválido ou reservado', async () => {
    const b = novo();
    await expect(prepararAgendaPublica(b, 'Ana Souza', 'Psicóloga')).rejects.toThrow(ErroValidacao);
    await expect(prepararAgendaPublica(b, 'admin', 'Psicóloga')).rejects.toThrow(ErroValidacao);
  });

  it('a assinatura confere com a chave pública e vale só para aquele pedido', async () => {
    const b = novo();
    const c = await prepararAgendaPublica(b, 'ana-inventada', 'Psicóloga');
    const corpo = JSON.stringify({ a: 1 });
    const { apelido, assinatura } = await assinarPedidoAgenda(b, 'publicar', corpo, 1000);
    expect(apelido).toBe('ana-inventada');
    const pub = deBase64(c.chaveAssinatura);
    const frase = await fraseAssinada('publicar', apelido, 1000, corpo);
    expect(assinaturaConfere(pub, frase, deBase64Url(assinatura))).toBe(true);
    const outra = await fraseAssinada('excluir', apelido, 1000, corpo);
    expect(assinaturaConfere(pub, outra, deBase64Url(assinatura))).toBe(false);
  });

  it('WhatsApp do Brasil, apresentação sem < >, modelo só com as variáveis', async () => {
    const b = novo();
    await prepararAgendaPublica(b, 'ana-inventada', 'Psicóloga');
    expect(salvarAgendaPublica(b, { whatsapp: '(11) 98888-7777' }).whatsapp).toBe('5511988887777');
    expect(() => salvarAgendaPublica(b, { whatsapp: '+1 202 555 0100' })).toThrow(ErroValidacao);
    expect(() => salvarAgendaPublica(b, { apresentacao: '<script>' })).toThrow(ErroValidacao);
    expect(() => salvarAgendaPublica(b, { modelo: 'CPF {cpf}' })).toThrow(ErroValidacao);
    expect(salvarAgendaPublica(b, { modo: 'so_livres', titulo: 'Psicólogo' })).toMatchObject({
      modo: 'so_livres',
      titulo: 'Psicólogo',
    });
  });

  it('links por canal: cria, desliga, gera de novo e apaga; o principal fica', async () => {
    const b = novo();
    await prepararAgendaPublica(b, 'ana-inventada', 'Psicóloga');
    const l = criarLinkAgenda(b, 'Instagram');
    expect(l.id).toMatch(/^[a-z2-9]{8}$/);
    expect(() => criarLinkAgenda(b, '  ')).toThrow(ErroValidacao);
    let c = mudarLinkAgenda(b, l.id, 'desligar');
    expect(c.links.find((x) => x.nome === 'Instagram')?.ativo).toBe(false);
    c = mudarLinkAgenda(b, l.id, 'gerar_de_novo');
    const novoId = c.links.find((x) => x.nome === 'Instagram')?.id;
    expect(novoId).not.toBe(l.id);
    expect(c.links.find((x) => x.nome === 'Instagram')?.ativo).toBe(true);
    c = mudarLinkAgenda(b, 'principal', 'gerar_de_novo');
    expect(c.links[0]?.id).toBe('principal');
    c = mudarLinkAgenda(b, 'principal', 'apagar');
    expect(c.links.map((x) => x.id)).toContain('principal');
    c = mudarLinkAgenda(b, novoId as string, 'apagar');
    expect(c.links).toHaveLength(1);
    esquecerAgendaPublica(b);
    expect(obterAgendaPublica(b)).toBeNull();
  });
});

describe('publicação montada no aparelho', () => {
  const sessao = (data: string, hora: string, extra: Record<string, unknown> = {}) => ({
    data,
    hora_inicio: hora,
    duracao_min: 50,
    presenca: null,
    ...extra,
  });
  const pacientes = [
    {
      id: 1,
      nome: 'Paciente Inventado Silva',
      sessoes: [
        sessao('2026-11-16', '09:00', { tema: 'Assunto secreto' }),
        sessao('2026-11-16', '23:30'),
        sessao('2026-11-17', '10:00', { presenca: 'falta_justificada' }),
      ],
    },
  ] as unknown as PacienteLista[];
  const externos = [
    {
      id: 'x1',
      titulo: 'Dentista da Ana',
      local: 'Rua Inventada, 10',
      inicio: '2026-11-16T14:00',
      fim: '2026-11-16T15:00',
    },
    { id: 'x2', titulo: 'Livre', inicio: '2026-11-16T16:00', fim: '2026-11-16T17:00', livre: true },
    { id: 'x3', titulo: 'Congresso', inicio: '2026-11-18', fim: '2026-11-18', diaInteiro: true },
  ] as unknown as CompromissoExterno[];

  it('o que ocupa vira só começo e fim (passa da meia-noite, dia inteiro, livres e faltas justificadas fora)', () => {
    expect(ocupadosDe(pacientes, externos, '2026-11-16', '2026-11-20')).toEqual([
      { inicio: '2026-11-16T09:00', fim: '2026-11-16T09:50' },
      { inicio: '2026-11-16T23:30', fim: '2026-11-17T00:20' },
      { inicio: '2026-11-16T14:00', fim: '2026-11-16T15:00' },
      { inicio: '2026-11-18T00:00', fim: '2026-11-19T00:00' },
    ]);
  });

  it('nenhum nome, título, local ou id de paciente ou compromisso entra na publicação', async () => {
    const b = novo();
    const config = await prepararAgendaPublica(b, 'ana-inventada', 'Psicóloga');
    const semana = Array.from({ length: 7 }, (_, d) =>
      d >= 1 && d <= 5 ? [{ de: '08:00', ate: '18:00' }] : [],
    );
    const pub = montarPublicacao({
      config,
      perfil: { nome: 'Ana Inventada', crp: '06/000000', cor: null },
      horario: { semana, excecoes: [], regras: { ...REGRAS_RESERVA_PADRAO, antecedenciaHoras: 0 } },
      ocupados: ocupadosDe(pacientes, externos, '2026-11-16', '2026-11-20'),
      agora: new Date('2026-11-16T09:00:00Z'),
    });
    const texto = JSON.stringify(pub);
    for (const proibido of ['Paciente', 'Silva', 'secreto', 'Dentista', 'Rua', 'Congresso', 'x1'])
      expect(texto).not.toContain(proibido);
    const seg = pub.mascara.dias.find((d) => d.data === '2026-11-16');
    // 09:00 (sessão) e 14:00 (dentista) indisponíveis; 16:00 (evento "livre") continua livre.
    expect(seg?.h).toContainEqual([9 * 60, 'I']);
    expect(seg?.h).toContainEqual([14 * 60, 'I']);
    expect(seg?.h).toContainEqual([16 * 60, 'L']);
    // O congresso de dia inteiro deixa a quarta toda indisponível.
    const qua = pub.mascara.dias.find((d) => d.data === '2026-11-18');
    expect(qua?.h.every(([, e]) => e === 'I')).toBe(true);
  });

  it('agenda desligada publica a máscara vazia', async () => {
    const b = novo();
    const config = {
      ...(await prepararAgendaPublica(b, 'ana-inventada', 'Psicóloga')),
      ligada: false,
    };
    const pub = montarPublicacao({
      config,
      perfil: { nome: 'Ana Inventada', crp: '06/000000', cor: null },
      horario: {
        semana: Array.from({ length: 7 }, () => [{ de: '08:00', ate: '18:00' }]),
        excecoes: [],
        regras: REGRAS_RESERVA_PADRAO,
      },
      ocupados: [],
    });
    expect(pub.mascara.dias).toEqual([]);
  });
});

describe('pedidos de horário recebidos (fase 5)', () => {
  const ficha = (envio: string, extra: Record<string, unknown> = {}) => ({
    v: 1,
    envio,
    em: '2026-11-15T12:00:00.000Z',
    link: 'principal',
    horario: { data: '2026-11-24', min: 540, duracao: 50 },
    para: 'si',
    pessoa: {
      nome: 'Maria Inventada Silva',
      cpf: '52998224725',
      email: 'maria@example.com',
      celular: '+5511988887777',
    },
    menor: null,
    consentimento: 'Autorizo (texto de teste).',
    contatoFuturo: true,
    ...extra,
  });
  const selado = (chave: string, f: unknown) =>
    paraBase64(selar(deBase64(chave), new TextEncoder().encode(JSON.stringify(f))));

  it('abre com a chave da agenda, guarda uma vez e devolve tudo o que tratou', async () => {
    const b = novo();
    const c = await prepararAgendaPublica(b, 'ana-inventada', 'Psicóloga');
    const pedidos = [
      {
        envio: 'envio-aaaaaaaaaaaaaa',
        link: 'principal',
        pacote: selado(c.chaveCaixa, ficha('envio-aaaaaaaaaaaaaa')),
        recebido_em: Date.UTC(2026, 10, 15, 12),
      },
      // Selado para outra chave: não abre.
      {
        envio: 'envio-bbbbbbbbbbbbbb',
        link: 'principal',
        pacote: selado(paraBase64(new Uint8Array(32).fill(3)), ficha('envio-bbbbbbbbbbbbbb')),
        recebido_em: 0,
      },
      // Envio de dentro diferente do de fora (pacote reaproveitado): recusa.
      {
        envio: 'envio-cccccccccccccc',
        link: 'principal',
        pacote: selado(c.chaveCaixa, ficha('outro-envio-qualquer')),
        recebido_em: 0,
      },
      // CPF inválido (página adulterada): recusa.
      {
        envio: 'envio-dddddddddddddd',
        link: 'principal',
        pacote: selado(
          c.chaveCaixa,
          ficha('envio-dddddddddddddd', {
            pessoa: {
              nome: 'Maria Inventada',
              cpf: '11111111111',
              email: 'm@example.com',
              celular: '+5511988887777',
            },
          }),
        ),
        recebido_em: 0,
      },
      { envio: 'envio-eeeeeeeeeeeeee', link: 'principal', pacote: 'lixo', recebido_em: 0 },
    ];
    const r = await receberPedidosAgenda(b, pedidos, new Date('2026-11-15T13:00:00Z'));
    expect(r).toEqual({ tratados: pedidos.map((p) => p.envio), novos: 1, recusados: 4 });
    const linhas = b.all('SELECT * FROM pedidos_horario');
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      id: 'envio-aaaaaaaaaaaaaa',
      data: '2026-11-24',
      minuto: 540,
      nome: 'Maria Inventada Silva',
      cpf: '52998224725',
      celular: '+5511988887777',
      situacao: 'novo',
      contato_futuro: 1,
    });
    // Outro aparelho busca o mesmo pedido: não duplica.
    const de_novo = await receberPedidosAgenda(b, pedidos.slice(0, 1));
    expect(de_novo.novos).toBe(0);
    expect(b.all('SELECT id FROM pedidos_horario')).toHaveLength(1);
  });
});
