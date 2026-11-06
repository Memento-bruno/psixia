// Os pedidos da conformidade (grupo G) entre a tela e o worker do banco, num arquivo só: o
// protocolo junta `PedidosConformidade` aos outros e o worker espalha `tratadoresConformidade`.
import { hojeLocal } from '@psixia/core';
import type { Banco } from '@psixia/db';
import { pedirRetrato } from '@psixia/sync';
import { definirNaoContatar } from './campanhas';
import {
  type AnexoRestrito,
  type AvisoGuarda,
  apagarDeVez,
  arquivarAnexo,
  avisoDeGuarda,
  type CadastroEpsi,
  type ConfigConformidade,
  type ConformidadePaciente,
  cancelarPedidoExclusao,
  contarProtegidos,
  type DadosAnexo,
  type DestinoArquivos,
  type LembretePedido,
  listarAnexos,
  listarPedidosExclusao,
  obterArquivoAnexo,
  obterConfigConformidade,
  obterConformidadePaciente,
  type PedidoExclusao,
  type ResultadoApagar,
  registrarOnline,
  registrarPedidoExclusao,
  salvarAnexo,
  salvarDestino,
  salvarEpsi,
  type TipoApagavel,
} from './conformidade';
import {
  type ConteudoProntuario,
  conteudoProntuario,
  type OpcoesExportacao,
} from './exportarProntuario';

type Vazio = Record<string, never>;

export type PedidosConformidade = {
  conformidadePaciente: { pedido: { pacienteId: string }; resposta: ConformidadePaciente };
  /** Antes de apagar: quem ainda está nos 5 anos de guarda (vazio = pode apagar sem aviso). */
  avisoDeGuarda: {
    pedido: { pacienteId?: string; sessaoIds?: string[]; anexoIds?: string[] };
    resposta: AvisoGuarda[];
  };
  contarProtegidos: { pedido: Vazio; resposta: number };
  registrarPedidoExclusao: {
    pedido: { pacienteId: string; pedidoEm: string };
    resposta: PedidoExclusao;
  };
  cancelarPedidoExclusao: { pedido: { pacienteId: string }; resposta: true };
  registrarOnline: {
    pedido: { pacienteId: string; justificativa: string; responsavel: boolean };
    resposta: true;
  };
  listarPedidosExclusao: { pedido: Vazio; resposta: LembretePedido[] };
  obterConfigConformidade: { pedido: Vazio; resposta: ConfigConformidade };
  salvarEpsi: { pedido: { epsi: CadastroEpsi | null }; resposta: true };
  salvarDestino: { pedido: { destino: DestinoArquivos | null }; resposta: true };
  listarAnexos: { pedido: { pacienteId: string }; resposta: AnexoRestrito[] };
  obterArquivoAnexo: {
    pedido: { id: string };
    resposta: { nome: string; mime: string; bytes: Uint8Array } | null;
  };
  salvarAnexo: { pedido: { pacienteId: string; dados: DadosAnexo; id?: string }; resposta: string };
  arquivarAnexo: { pedido: { id: string }; resposta: true };
  /** Apaga de vez itens da lixeira; os da guarda só com `mesmoNaGuarda`. */
  apagarDeVez: {
    pedido: { itens: { tipo: TipoApagavel; id: string }[]; mesmoNaGuarda: boolean };
    resposta: ResultadoApagar;
  };
  conteudoProntuario: {
    pedido: { pacienteId: string; opcoes: OpcoesExportacao };
    resposta: ConteudoProntuario;
  };
};

type Tratadores = {
  [T in keyof PedidosConformidade]: (
    d: PedidosConformidade[T]['pedido'],
  ) => Promise<PedidosConformidade[T]['resposta']>;
};

export function tratadoresConformidade(aberto: () => Banco): Tratadores {
  return {
    conformidadePaciente: async ({ pacienteId }) =>
      obterConformidadePaciente(aberto(), pacienteId, hojeLocal()),
    avisoDeGuarda: async (alvo) => avisoDeGuarda(aberto(), alvo, hojeLocal()),
    contarProtegidos: async () => contarProtegidos(aberto(), hojeLocal()),
    registrarPedidoExclusao: async ({ pacienteId, pedidoEm }) => {
      const b = aberto();
      const r = registrarPedidoExclusao(b, pacienteId, pedidoEm, hojeLocal());
      // Quem pediu a exclusão sai das campanhas (o mesmo "não contatar" da tela de Campanhas).
      definirNaoContatar(b, pacienteId, pedidoEm);
      return r;
    },
    cancelarPedidoExclusao: async ({ pacienteId }) => {
      cancelarPedidoExclusao(aberto(), pacienteId);
      return true;
    },
    registrarOnline: async ({ pacienteId, justificativa, responsavel }) => {
      registrarOnline(aberto(), pacienteId, { justificativa, responsavel });
      return true;
    },
    listarPedidosExclusao: async () => listarPedidosExclusao(aberto(), hojeLocal()),
    obterConfigConformidade: async () => obterConfigConformidade(aberto()),
    salvarEpsi: async ({ epsi }) => {
      salvarEpsi(aberto(), epsi);
      return true;
    },
    salvarDestino: async ({ destino }) => {
      salvarDestino(aberto(), destino);
      return true;
    },
    listarAnexos: async ({ pacienteId }) => listarAnexos(aberto(), pacienteId),
    obterArquivoAnexo: async ({ id }) => obterArquivoAnexo(aberto(), id),
    salvarAnexo: async ({ pacienteId, dados, id }) => salvarAnexo(aberto(), pacienteId, dados, id),
    arquivarAnexo: async ({ id }) => {
      arquivarAnexo(aberto(), id);
      return true;
    },
    apagarDeVez: async ({ itens, mesmoNaGuarda }) => {
      const b = aberto();
      const r = apagarDeVez(b, itens, { mesmoNaGuarda }, hojeLocal());
      // A cópia inteira da nuvem vai de novo, já sem o que foi apagado.
      if (r.apagados > 0) pedirRetrato(b);
      return r;
    },
    conteudoProntuario: async ({ pacienteId, opcoes }) =>
      conteudoProntuario(aberto(), pacienteId, opcoes, hojeLocal()),
  };
}
