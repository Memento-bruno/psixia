// Área do paciente no banco (ADR 0029): convite, ligação, "Meu cadastro", liberar, recolher,
// desligar e a fila para a caixa de passagem. O paciente é simulado com o mesmo código da página
// (abre a carta com a chave dele e sela a resposta para o pedido). Dados INVENTADOS.
import {
  type CartaParaPaciente,
  type DadosResposta,
  lerCarta,
  lerConviteLink,
  TITULO_MEU_CADASTRO,
} from '@psixia/core';
import { prontoCaixa } from '@psixia/crypto/caixa';
import {
  abrirParaPaciente,
  type ChavesPaciente,
  lerFragmento,
  novasChavesPaciente,
  selarResposta,
} from '@psixia/crypto/envelope';
import { aplicarMigracoes, type Banco, valor } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  convidarArea,
  desligarArea,
  envelopesParaEnviar,
  gravarEnderecoDaArea,
  liberarNaArea,
  marcarEntregues,
  receberNaArea,
  recolherDaArea,
  situacaoArea,
} from './areaPaciente';
import { listarPedidos } from './envelope';
import { criarPaciente, type DadosPaciente, obterPaciente } from './pacientes';

beforeAll(prontoCaixa);

const AGORA = new Date('2026-11-15T12:00:00.000Z');
const DEPOIS = (dias: number) => new Date(AGORA.getTime() + dias * 86_400_000);
const CODIGO = 'c'.repeat(43);

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

const PACIENTE: DadosPaciente = {
  nome: 'Paciente Inventada Exemplo',
  nascimento: '1990-03-07',
  sexo: null,
  escolaridade: null,
  formacao: null,
  profissao: 'Arquiteta',
  nacionalidade: null,
  naturalidade: null,
  cpf: null,
  email: 'paciente@exemplo.invalid',
  celular: null,
  valor_sessao_centavos: null,
  status: 'ativo',
  contato_nome: null,
  contato_telefone: null,
};

/** O paciente aceita o convite: lê o link e devolve a chave dele selada para o convite. */
async function aceitarConvite(fragmento: string, chaves: ChavesPaciente, codigo?: string) {
  const convite = lerConviteLink(await lerFragmento(fragmento));
  return selarResposta(convite.k, convite.id, {
    tipo: 'vinculo',
    chave: chaves.publica,
    ...(codigo ? { codigo } : {}),
  });
}

/** O que a caixa entrega ao paciente, aberto com a chave dele. */
async function cartasDoPaciente(b: Banco, chaves: ChavesPaciente): Promise<CartaParaPaciente[]> {
  const fila = envelopesParaEnviar(b);
  const cartas: CartaParaPaciente[] = [];
  for (const e of fila) cartas.push(lerCarta((await abrirParaPaciente(chaves, e.envelope)).dados));
  marcarEntregues(
    b,
    fila.map((e) => e.id),
    AGORA,
  );
  return cartas;
}

async function ligado() {
  const b = novo();
  const p = criarPaciente(b, PACIENTE);
  const chaves = await novasChavesPaciente();
  const { fragmento } = await convidarArea(b, p, 'ana-souza', AGORA);
  const [r] = await receberNaArea(b, await aceitarConvite(fragmento, chaves, CODIGO), AGORA);
  return { b, p, chaves, r };
}

describe('área do paciente no banco', () => {
  it('convite: link sem dado clínico; ao aceitar, liga e libera o "Meu cadastro" já preenchido', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const { fragmento } = await convidarArea(b, p, 'ana-souza', AGORA);
    const convite = lerConviteLink(await lerFragmento(fragmento));
    expect(convite.para).toBe('Paciente');
    expect(convite.agenda).toBe('ana-souza');
    expect(fragmento).not.toContain('Inventada');
    expect(situacaoArea(b, p, AGORA)).toMatchObject({ ligado: false, convite: { id: convite.id } });

    const chaves = await novasChavesPaciente();
    const [r] = await receberNaArea(b, await aceitarConvite(fragmento, chaves, CODIGO), AGORA);
    expect(r?.resultado).toBe('recebido');
    expect(situacaoArea(b, p, AGORA)).toMatchObject({
      ligado: true,
      convite: null,
      temEndereco: true,
      aEnviar: 1,
    });

    const [carta] = await cartasDoPaciente(b, chaves);
    if (carta?.tipo !== 'liberar') throw new Error('esperava liberar');
    expect(carta.pedido.titulo).toBe(TITULO_MEU_CADASTRO);
    expect(carta.pedido.conteudo.tipo).toBe('cadastro');
    // Só os dados do cadastro, sem a anamnese.
    if (carta.pedido.conteudo.tipo !== 'cadastro') throw new Error();
    expect(carta.pedido.conteudo.secoes).toHaveLength(1);
    expect(carta.valores?.['cad.nascimento']).toEqual({ data: '1990-03-07' });
    expect(carta.valores?.['cad.profissao']).toEqual({ texto: 'Arquiteta' });
    expect(situacaoArea(b, p, AGORA).aEnviar).toBe(0);
  });

  it('convite é de uso único, e trocar o convite fecha o anterior', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const chaves = await novasChavesPaciente();
    const velho = await convidarArea(b, p, undefined, AGORA);
    const novoConvite = await convidarArea(b, p, undefined, AGORA);
    const [r1] = await receberNaArea(b, await aceitarConvite(velho.fragmento, chaves), AGORA);
    expect(r1?.resultado).toBe('desconhecido');
    const resposta = await aceitarConvite(novoConvite.fragmento, chaves);
    expect((await receberNaArea(b, resposta, AGORA))[0]?.resultado).toBe('recebido');
    expect((await receberNaArea(b, resposta, AGORA))[0]?.resultado).toBe('repetido');
  });

  it('convite vencido não liga; resposta sem chave válida é recusada', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const chaves = await novasChavesPaciente();
    const c = await convidarArea(b, p, undefined, AGORA);
    const convite = lerConviteLink(await lerFragmento(c.fragmento));
    const tarde = await selarResposta(
      convite.k,
      convite.id,
      { tipo: 'vinculo', chave: chaves.publica },
      DEPOIS(20),
    );
    expect((await receberNaArea(b, tarde, DEPOIS(20)))[0]?.resultado).toBe('vencido');
    const ruim = await selarResposta(convite.k, convite.id, { tipo: 'vinculo', chave: 'x' }, AGORA);
    expect((await receberNaArea(b, ruim, AGORA))[0]?.resultado).toBe('invalido');
    expect(situacaoArea(b, p, AGORA).ligado).toBe(false);
  });

  it('sem endereço da caixa, os envelopes esperam; com o código, saem', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const chaves = await novasChavesPaciente();
    const { fragmento } = await convidarArea(b, p, undefined, AGORA);
    await receberNaArea(b, await aceitarConvite(fragmento, chaves), AGORA);
    expect(situacaoArea(b, p, AGORA)).toMatchObject({ temEndereco: false, aEnviar: 1 });
    expect(envelopesParaEnviar(b)).toHaveLength(0);
    gravarEnderecoDaArea(b, p, CODIGO, AGORA);
    const fila = envelopesParaEnviar(b);
    expect(fila).toHaveLength(1);
    expect(fila[0]?.codigo).toBe(CODIGO);
    // Na fila só vai o envelope selado.
    expect(fila[0]?.envelope).not.toContain('Arquiteta');
  });

  it('só libera para paciente ligado', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    await expect(liberarNaArea(b, { pacienteId: p, tipo: 'diario' }, AGORA)).rejects.toThrow();
  });

  it('liberar: o paciente responde pela área e a resposta entra como no link', async () => {
    const { b, p, chaves } = await ligado();
    await cartasDoPaciente(b, chaves);
    await liberarNaArea(
      b,
      {
        pacienteId: p,
        tipo: 'tarefa',
        tarefa: {
          id: 't1',
          titulo: 'Registro de pensamentos',
          instrucao: 'Anote uma situação.',
          campos: [{ id: 'situacao', rotulo: 'Situação', tipo: 'texto_longo' }],
        },
      },
      AGORA,
    );
    const [carta] = await cartasDoPaciente(b, chaves);
    if (carta?.tipo !== 'liberar') throw new Error('esperava liberar');
    const dados: DadosResposta = {
      tipo: 'tarefa',
      valores: { situacao: { texto: 'Fila do banco' } },
    };
    const resposta = await selarResposta(carta.pedido.k, carta.pedido.id, dados, AGORA);
    const [r] = await receberNaArea(b, resposta, AGORA);
    expect(r?.resultado).toBe('recebido');
    const pedido = listarPedidos(b, p, AGORA).find((x) => x.id === carta.pedido.id);
    expect(pedido?.situacao).toBe('recebido');
  });

  it('diário liberado na área fica aberto 120 dias e aceita vários envios', async () => {
    const { b, p, chaves } = await ligado();
    await cartasDoPaciente(b, chaves);
    await liberarNaArea(b, { pacienteId: p, tipo: 'diario' }, AGORA);
    const [carta] = await cartasDoPaciente(b, chaves);
    if (carta?.tipo !== 'liberar') throw new Error('esperava liberar');
    expect(Date.parse(carta.pedido.exp)).toBeGreaterThan(DEPOIS(119).getTime());
    for (const [i, data] of ['2026-11-15', '2026-11-16'].entries()) {
      const env = await selarResposta(carta.pedido.k, carta.pedido.id, {
        tipo: 'diario',
        dias: [{ data, humor: 3 + i, sono: 7, nota: null }],
      });
      expect((await receberNaArea(b, env, DEPOIS(i)))[0]?.resultado).toBe('recebido');
    }
  });

  it('"Meu cadastro" respondido: entra como rascunho e sai outro já com os valores novos', async () => {
    const { b, p, chaves } = await ligado();
    const [primeiro] = await cartasDoPaciente(b, chaves);
    if (primeiro?.tipo !== 'liberar') throw new Error('esperava liberar');
    const resposta = await selarResposta(primeiro.pedido.k, primeiro.pedido.id, {
      tipo: 'cadastro',
      valores: { 'cad.profissao': { texto: 'Professora' } },
    });
    expect((await receberNaArea(b, resposta, AGORA))[0]?.resultado).toBe('recebido');
    // A ficha só muda quando a psicóloga aceitar.
    expect(obterPaciente(b, p)?.profissao).toBe('Arquiteta');
    const [segundo] = await cartasDoPaciente(b, chaves);
    if (segundo?.tipo !== 'liberar') throw new Error('esperava liberar');
    expect(segundo.pedido.id).not.toBe(primeiro.pedido.id);
    expect(segundo.valores?.['cad.profissao']).toEqual({ texto: 'Professora' });
    const abertos = listarPedidos(b, p, AGORA).filter(
      (x) => x.titulo === TITULO_MEU_CADASTRO && x.situacao === 'aguardando',
    );
    expect(abertos).toHaveLength(1);
  });

  it('recolher: cancela o pedido e avisa a área; resposta depois é recusada', async () => {
    const { b, p, chaves } = await ligado();
    await cartasDoPaciente(b, chaves);
    const { id } = await liberarNaArea(b, { pacienteId: p, tipo: 'diario' }, AGORA);
    const [liberado] = await cartasDoPaciente(b, chaves);
    await recolherDaArea(b, id, AGORA);
    const [aviso] = await cartasDoPaciente(b, chaves);
    expect(aviso).toEqual({ tipo: 'recolher', pedidoId: id });
    if (liberado?.tipo !== 'liberar') throw new Error('esperava liberar');
    const tarde = await selarResposta(liberado.pedido.k, liberado.pedido.id, {
      tipo: 'diario',
      dias: [{ data: '2026-11-15', humor: 3, sono: null, nota: null }],
    });
    expect((await receberNaArea(b, tarde, AGORA))[0]?.resultado).toBe('cancelado');
  });

  it('desligar: avisa o paciente, recolhe o que está aberto e não libera mais nada', async () => {
    const { b, p, chaves } = await ligado();
    await cartasDoPaciente(b, chaves);
    await liberarNaArea(b, { pacienteId: p, tipo: 'diario' }, AGORA);
    await cartasDoPaciente(b, chaves);
    await desligarArea(b, p, AGORA);
    const cartas = await cartasDoPaciente(b, chaves);
    expect(cartas).toEqual([{ tipo: 'desligar' }]);
    expect(situacaoArea(b, p, AGORA).ligado).toBe(false);
    expect(listarPedidos(b, p, AGORA).filter((x) => x.situacao === 'aguardando')).toHaveLength(0);
    await expect(liberarNaArea(b, { pacienteId: p, tipo: 'diario' }, AGORA)).rejects.toThrow();
  });

  it('entregue sai da fila e o texto selado é apagado do banco', async () => {
    const { b, chaves } = await ligado();
    const fila = envelopesParaEnviar(b);
    expect(fila).toHaveLength(1);
    await cartasDoPaciente(b, chaves);
    expect(envelopesParaEnviar(b)).toHaveLength(0);
    const id = fila[0]?.id as string;
    expect(valor<string>(b, 'SELECT envelope FROM caixa_saida WHERE id = ?', [id])).toBe('');
  });

  it('um paciente com a área de outra psicóloga não interfere (cada banco só conhece o seu)', async () => {
    const chaves = await novasChavesPaciente();
    const ana = novo();
    const bia = novo();
    const pa = criarPaciente(ana, PACIENTE);
    const pb = criarPaciente(bia, PACIENTE);
    const ca = await convidarArea(ana, pa, 'ana-souza', AGORA);
    const cb = await convidarArea(bia, pb, 'bia-lima', AGORA);
    await receberNaArea(ana, await aceitarConvite(ca.fragmento, chaves, CODIGO), AGORA);
    await receberNaArea(bia, await aceitarConvite(cb.fragmento, chaves, 'd'.repeat(43)), AGORA);
    await desligarArea(ana, pa, AGORA);
    expect(situacaoArea(ana, pa, AGORA).ligado).toBe(false);
    expect(situacaoArea(bia, pb, AGORA).ligado).toBe(true);
    await expect(
      liberarNaArea(bia, { pacienteId: pb, tipo: 'diario' }, AGORA),
    ).resolves.toBeTruthy();
  });
});
