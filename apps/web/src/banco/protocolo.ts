// Mensagens entre a tela e o Web Worker que guarda o banco. A chave do banco só existe dentro do
// worker; a tela nunca a vê.
import type { PacienteExemplo, PacienteLista } from './consultas';

export type Situacao = 'novo' | 'bloqueado' | 'aberto';

export type ResumoImportacao = {
  ok: boolean;
  pacientes: number;
  sessoes: number;
  jaImportado: boolean;
  /** Texto do relatório de conferência (só contagens e totais). */
  texto: string;
};

export type Pedidos = {
  situacao: { pedido: Record<string, never>; resposta: Situacao };
  criar: { pedido: { senha: string }; resposta: Situacao };
  desbloquear: { pedido: { senha: string }; resposta: Situacao };
  bloquear: { pedido: Record<string, never>; resposta: Situacao };
  trocarSenha: { pedido: { atual: string; nova: string }; resposta: true };
  vazio: { pedido: Record<string, never>; resposta: boolean };
  importarLegado: { pedido: { bytes: ArrayBuffer; nome: string }; resposta: ResumoImportacao };
  gravarExemplo: { pedido: { pacientes: PacienteExemplo[] }; resposta: true };
  listarPacientes: { pedido: Record<string, never>; resposta: PacienteLista[] };
};

export type TipoPedido = keyof Pedidos;

export type Mensagem = {
  [T in TipoPedido]: { id: number; tipo: T; dados: Pedidos[T]['pedido'] };
}[TipoPedido];

export type Retorno =
  | { id: number; ok: true; resultado: unknown }
  | { id: number; ok: false; codigo: string; mensagem: string };
