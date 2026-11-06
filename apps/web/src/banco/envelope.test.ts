// Envelope cifrado no banco (ADR 0026): pedido, resposta do "paciente" (simulada com o mesmo código
// da página), uso único, validade, adulteração, e onde cada resposta entra. Dados INVENTADOS.
import { type DadosResposta, lerPedidoLink, type PedidoLink } from '@psixia/core';
import { prontoCaixa } from '@psixia/crypto/caixa';
import { lerFragmento, selarResposta } from '@psixia/crypto/envelope';
import { aplicarMigracoes, type Banco, valor } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  apagarPedido,
  cancelarPedido,
  criarPedido,
  decidirCampos,
  diarioDoPaciente,
  esquecerChavesVencidas,
  linkDoPedido,
  listarPedidos,
  PRAZO_ENTREGA_DIAS,
  receberRespostas,
  salvarTarefas,
  tarefasDaBiblioteca,
} from './envelope';
import { obterFormulario } from './formularios';
import { salvarModeloDocumento } from './modelosDocumento';
import { criarPaciente, type DadosPaciente, obterPaciente } from './pacientes';
import { listarDocumentosEmitidos, obterDocumentoEmitido } from './profissional';
import { criarQuestionario, listarAplicacoes } from './questionarios';

beforeAll(prontoCaixa);

const AGORA = new Date('2026-11-06T12:00:00.000Z');
const DEPOIS = (dias: number) => new Date(AGORA.getTime() + dias * 86_400_000);

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

const PACIENTE: DadosPaciente = {
  nome: 'Paciente Inventada Exemplo',
  nascimento: null,
  sexo: null,
  escolaridade: null,
  formacao: null,
  profissao: null,
  nacionalidade: null,
  naturalidade: null,
  cpf: null,
  email: null,
  celular: null,
  valor_sessao_centavos: null,
  status: 'ativo',
  contato_nome: null,
  contato_telefone: null,
};

/** O que a página do paciente faz: lê o fragmento e sela a resposta. */
async function responder(fragmento: string, dados: DadosResposta, quando = AGORA) {
  const link: PedidoLink = lerPedidoLink(await lerFragmento(fragmento));
  return { link, envelope: await selarResposta(link.k, link.id, dados, quando) };
}

describe('envelope cifrado no banco', () => {
  it('o link leva só a chave pública e o primeiro nome; a privada fica no banco', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const { id, fragmento } = await criarPedido(b, { pacienteId: p, tipo: 'diario' }, AGORA);
    const link = lerPedidoLink(await lerFragmento(fragmento));
    expect(link.para).toBe('Paciente');
    expect(fragmento).not.toContain('Inventada');
    const privada = valor<string>(b, 'SELECT chave_privada FROM pedidos_paciente WHERE id = ?', [
      id,
    ]);
    expect(privada).toBeTruthy();
    expect(JSON.stringify(link)).not.toContain(privada as string);
  });

  it('tarefa: ida e volta, e uso único (a mesma ou outra resposta não entra de novo)', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const [tarefa] = tarefasDaBiblioteca(b);
    if (!tarefa) throw new Error('sem tarefa');
    const { id, fragmento } = await criarPedido(
      b,
      { pacienteId: p, tipo: 'tarefa', tarefa },
      AGORA,
    );
    const { envelope } = await responder(fragmento, {
      tipo: 'tarefa',
      valores: { situacao: { texto: 'Reunião de trabalho inventada' } },
    });
    const link = `https://exemplo.invalid/app/#/receber/${envelope}`;
    const [r1] = await receberRespostas(b, link, DEPOIS(1));
    expect(r1).toMatchObject({ resultado: 'recebido', pacienteId: p, tipo: 'tarefa' });
    const [pedido] = listarPedidos(b, p, DEPOIS(1));
    expect(pedido?.situacao).toBe('recebido');
    expect(pedido?.resposta).toEqual({
      tipo: 'tarefa',
      valores: { situacao: { texto: 'Reunião de trabalho inventada' } },
    });
    // A chave privada saiu junto com a primeira resposta.
    expect(valor(b, 'SELECT chave_privada FROM pedidos_paciente WHERE id = ?', [id])).toBeNull();
    const [r2] = await receberRespostas(b, envelope, DEPOIS(1));
    expect(r2?.resultado).toBe('repetido');
    const { envelope: outra } = await responder(fragmento, {
      tipo: 'tarefa',
      valores: { situacao: { texto: 'Outra resposta' } },
    });
    const [r3] = await receberRespostas(b, outra, DEPOIS(1));
    expect(r3?.resultado).toBe('repetido');
    expect(listarPedidos(b, p, DEPOIS(1))[0]?.resposta).toEqual(pedido?.resposta);
  });

  it('link adulterado é recusado e não gasta o pedido', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const { fragmento } = await criarPedido(b, { pacienteId: p, tipo: 'diario' }, AGORA);
    const { envelope } = await responder(fragmento, {
      tipo: 'diario',
      dias: [{ data: '2026-11-05', humor: 3, sono: 7, nota: null }],
    });
    const i = envelope.length - 20;
    const adulterado =
      envelope.slice(0, i) + (envelope[i] === 'x' ? 'y' : 'x') + envelope.slice(i + 1);
    const [r] = await receberRespostas(b, adulterado, AGORA);
    expect(r?.resultado).toBe('invalido');
    expect(diarioDoPaciente(b, p)).toEqual([]);
    const [ok] = await receberRespostas(b, envelope, AGORA);
    expect(ok?.resultado).toBe('recebido');
  });

  it('pedido vencido: resposta feita depois do prazo é recusada; feita no prazo entra', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const [tarefa] = tarefasDaBiblioteca(b);
    if (!tarefa) throw new Error('sem tarefa');
    const pedido = await criarPedido(b, { pacienteId: p, tipo: 'tarefa', tarefa, dias: 3 }, AGORA);
    const dados: DadosResposta = { tipo: 'tarefa', valores: { emocao: { texto: 'Calma' } } };
    const tarde = await responder(pedido.fragmento, dados, DEPOIS(5));
    const [r1] = await receberRespostas(b, tarde.envelope, DEPOIS(5));
    expect(r1?.resultado).toBe('vencido');
    expect(listarPedidos(b, p, DEPOIS(5))[0]?.situacao).toBe('vencido');
    // Respondida no prazo e colada só 10 dias depois: entra.
    const noPrazo = await responder(pedido.fragmento, dados, DEPOIS(2));
    const [r2] = await receberRespostas(b, noPrazo.envelope, DEPOIS(12));
    expect(r2?.resultado).toBe('recebido');
  });

  it('a chave de um pedido vencido some depois do prazo de entrega', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const pedido = await criarPedido(b, { pacienteId: p, tipo: 'diario', dias: 1 }, AGORA);
    const resposta = await responder(pedido.fragmento, {
      tipo: 'diario',
      dias: [{ data: '2026-11-06', humor: 4, sono: null, nota: null }],
    });
    expect(esquecerChavesVencidas(b, DEPOIS(PRAZO_ENTREGA_DIAS + 3))).toBe(1);
    const [r] = await receberRespostas(b, resposta.envelope, DEPOIS(PRAZO_ENTREGA_DIAS + 3));
    expect(r?.resultado).toBe('vencido');
  });

  it('cancelado não recebe nem gera link de novo; apagado some da lista', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const pedido = await criarPedido(b, { pacienteId: p, tipo: 'diario' }, AGORA);
    expect((await linkDoPedido(b, pedido.id, AGORA)).fragmento).toBeTruthy();
    cancelarPedido(b, pedido.id, AGORA);
    await expect(linkDoPedido(b, pedido.id, AGORA)).rejects.toThrow();
    const { envelope } = await responder(pedido.fragmento, {
      tipo: 'diario',
      dias: [{ data: '2026-11-06', humor: 4, sono: null, nota: null }],
    });
    expect((await receberRespostas(b, envelope, AGORA))[0]?.resultado).toBe('cancelado');
    apagarPedido(b, pedido.id, AGORA);
    expect(listarPedidos(b, p, AGORA)).toEqual([]);
    expect((await receberRespostas(b, envelope, AGORA))[0]?.resultado).toBe('desconhecido');
  });

  it('questionário: pontua sozinho e entra nas aplicações (sem pontos no link)', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const q = criarQuestionario(b, { origem: 'exemplo:ficticio' });
    const pedido = await criarPedido(
      b,
      { pacienteId: p, tipo: 'questionario', questionarioId: q },
      AGORA,
    );
    const { link, envelope } = await responder(pedido.fragmento, {
      tipo: 'questionario',
      respostas: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`efe${i + 1}`, 2])),
    });
    expect(JSON.stringify(link)).not.toContain('pontos');
    expect(JSON.stringify(link)).not.toContain('Moderado');
    expect((await receberRespostas(b, envelope, AGORA))[0]?.resultado).toBe('recebido');
    expect(listarAplicacoes(b, p)[0]).toMatchObject({ pontuacao: 15, faixa: 'Moderado' });
  });

  it('termo: confere o hash, guarda o documento com a assinatura; texto trocado é recusado', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const dados = {
      tipo: 'documento' as const,
      titulo: 'Termo de exemplo',
      texto: 'Texto inventado do termo de consentimento.',
      profissional: { nome: 'Psicóloga Inventada', crp: '06/000000', cpf: null },
      localData: 'São Paulo, 6 de novembro de 2026',
    };
    const modeloId = salvarModeloDocumento(b, {
      tipo: 'documento',
      nome: 'Termo de exemplo',
      titulo: dados.titulo,
      texto: dados.texto,
    });
    const termo = { dados, modelo: { id: modeloId, versao: 1 } };
    const pedido = await criarPedido(b, { pacienteId: p, tipo: 'termo', termo }, AGORA);
    const { sha256Hex, textoAssinado } = await import('@psixia/core');
    const hash = await sha256Hex(textoAssinado(dados.titulo, dados.texto));
    const assinatura = {
      tipo: 'termo' as const,
      nome: 'Paciente Inventada Exemplo',
      cpf: '52998224725',
      assinadoEm: AGORA.toISOString(),
      rubrica: [[10, 10, 50, 40, 90, 20]],
    };
    const errado = await responder(pedido.fragmento, { ...assinatura, hash: 'f'.repeat(64) });
    expect((await receberRespostas(b, errado.envelope, AGORA))[0]?.resultado).toBe('invalido');
    const certo = await responder(pedido.fragmento, { ...assinatura, hash });
    expect((await receberRespostas(b, certo.envelope, AGORA))[0]?.resultado).toBe('recebido');
    const [doc] = listarDocumentosEmitidos(b, p);
    expect(doc?.titulo).toBe('Termo de exemplo');
    const completo = doc ? obterDocumentoEmitido(b, doc.id) : null;
    const texto = completo && 'texto' in completo.dados ? completo.dados.texto : '';
    expect(texto).toContain('Assinado eletronicamente por Paciente Inventada');
    expect(texto).toContain(hash);
    expect(listarPedidos(b, p, AGORA)[0]?.assinatura).toMatchObject({ hash, cpf: '52998224725' });
  });

  it('diário: vários envios até vencer, um registro por dia', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const pedido = await criarPedido(b, { pacienteId: p, tipo: 'diario' }, AGORA);
    const e1 = await responder(pedido.fragmento, {
      tipo: 'diario',
      dias: [
        { data: '2026-11-04', humor: 2, sono: 6, nota: 'Dia difícil inventado' },
        { data: '2026-11-05', humor: 3, sono: 7, nota: null },
      ],
    });
    const e2 = await responder(pedido.fragmento, {
      tipo: 'diario',
      dias: [
        { data: '2026-11-05', humor: 4, sono: 7, nota: null },
        { data: '2026-11-06', humor: 5, sono: 8, nota: null },
      ],
    });
    expect(
      (await receberRespostas(b, `${e1.envelope}\n${e2.envelope}`, AGORA)).map((r) => r.resultado),
    ).toEqual(['recebido', 'recebido']);
    expect((await receberRespostas(b, e1.envelope, AGORA))[0]?.resultado).toBe('repetido');
    expect(diarioDoPaciente(b, p).map((d) => [d.data, d.humor])).toEqual([
      ['2026-11-04', 2],
      ['2026-11-05', 4],
      ['2026-11-06', 5],
    ]);
    expect(listarPedidos(b, p, AGORA)[0]).toMatchObject({ situacao: 'aguardando', envios: 2 });
  });

  it('cadastro e anamnese: nada entra até a psicóloga aceitar, campo a campo', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const pedido = await criarPedido(b, { pacienteId: p, tipo: 'cadastro' }, AGORA);
    const link = lerPedidoLink(await lerFragmento(pedido.fragmento));
    if (link.conteudo.tipo !== 'cadastro') throw new Error('tipo');
    const campoTexto = link.conteudo.secoes
      .slice(1)
      .flatMap((s) => s.campos)
      .find((c) => c.tipo === 'texto_longo');
    if (!campoTexto) throw new Error('anamnese sem campo de texto');
    const resposta = await responder(pedido.fragmento, {
      tipo: 'cadastro',
      valores: {
        'cad.profissao': { texto: 'Arquiteta inventada' },
        'cad.email': { texto: 'paciente@exemplo.invalid' },
        [campoTexto.id]: { texto: 'Queixa inventada para o teste' },
      },
    });
    expect((await receberRespostas(b, resposta.envelope, AGORA))[0]?.resultado).toBe('recebido');
    expect(obterPaciente(b, p)?.profissao).toBeNull();
    decidirCampos(
      b,
      pedido.id,
      { 'cad.profissao': 'aceito', 'cad.email': 'ignorado', [campoTexto.id]: 'aceito' },
      AGORA,
    );
    const f = obterPaciente(b, p);
    expect(f?.profissao).toBe('Arquiteta inventada');
    expect(f?.email).toBeNull();
    expect(obterFormulario(b, p, 'anamnese').valores[campoTexto.id]?.texto).toBe(
      'Queixa inventada para o teste',
    );
    expect(listarPedidos(b, p, AGORA)[0]?.decisoes).toEqual({
      'cad.profissao': 'aceito',
      'cad.email': 'ignorado',
      [campoTexto.id]: 'aceito',
    });
  });

  it('biblioteca de tarefas: começa com as do Psixia e guarda as editadas', () => {
    const b = novo();
    const padrao = tarefasDaBiblioteca(b);
    expect(padrao.map((t) => t.id)).toEqual([
      'pensamentos',
      'respiracao',
      'exposicao',
      'atividades',
    ]);
    salvarTarefas(b, [{ ...padrao[0], titulo: 'Meu registro' } as (typeof padrao)[0]]);
    expect(tarefasDaBiblioteca(b).map((t) => t.titulo)).toEqual(['Meu registro']);
    expect(() =>
      salvarTarefas(b, [{ id: 'x', titulo: 'Sem perguntas', instrucao: '', campos: [] }]),
    ).toThrow();
  });
});
