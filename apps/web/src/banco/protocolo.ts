// Mensagens entre a tela e o Web Worker que guarda o banco. A chave do banco só existe dentro do
// worker; a tela nunca a vê.

import type { Presenca } from '@psieasy/core';
import type { Resumo } from '@psieasy/sync';
import type { DadosDocumento } from '../documentos/textos';
import type { PacienteExemplo, PacienteLista } from './consultas';
import type { FiltroPlanilha, TipoPlanilha } from './exportar';
import type { Formulario, TipoFormulario, ValorCampo } from './formularios';
import type { ItemLixeira } from './lixeira';
import type { DadosPaciente, FichaPaciente } from './pacientes';
import type { ResultadoPlanilha } from './planilhaPacientes';
import type { DadosProfissional, Imagem, TipoImagem } from './profissional';
import type { DadosSessao } from './sessoes';
import type { ConflitoTela, SituacaoSync } from './sincronia';

export type Provedor = 'google' | 'microsoft';
type Nuvem = { provedor: Provedor; token: string };

export type Situacao = 'novo' | 'bloqueado' | 'aberto';

export type Seguranca = {
  kitCriadoEm: string | null;
  /** Falso quando a sincronização foi ligada depois do kit e ele precisa ser refeito. */
  kitValeNaNuvem: boolean;
  senhaTrocada: boolean;
};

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
  seguranca: { pedido: Record<string, never>; resposta: Seguranca };
  /** As 24 palavras de um kit novo. Só vale depois de `confirmarKit`. */
  novoKit: { pedido: Record<string, never>; resposta: string[] };
  confirmarKit: { pedido: Record<string, never>; resposta: true };
  /** Esqueceu a senha: abre pelo kit e define uma senha nova. */
  recuperarComKit: { pedido: { palavras: string; nova: string }; resposta: Situacao };
  /**
   * Recuperação pelo suporte (chave mestra). `disponivel`: este app tem a chave pública.
   * `ligada`: a psicóloga não desligou (só se sabe com o app aberto). `copia`: o cofre deste
   * aparelho já tem a cópia, então dá para pedir a recuperação.
   */
  mestraSituacao: {
    pedido: Record<string, never>;
    resposta: { disponivel: boolean; ligada: boolean; copia: boolean };
  };
  definirMestra: { pedido: { ligada: boolean }; resposta: true };
  /**
   * O pedido para o suporte: só a chave dos dados selada, nada de pacientes. Funciona com o app
   * bloqueado. Com `bytes`, o pedido é o de um arquivo de backup.
   */
  pedidoDeRecuperacao: { pedido: { bytes?: ArrayBuffer }; resposta: string };
  /** A resposta do suporte, a senha provisória dita por ele e a senha nova. */
  destravarComArquivo: {
    pedido: { texto: string; senha: string; nova: string };
    resposta: Situacao;
  };
  /** Passkeys ligadas neste aparelho (sem segredo nenhum): servem à tela de bloqueio. */
  passkeys: {
    pedido: Record<string, never>;
    resposta: { id: string; sal: string; criadoEm: string }[];
  };
  /** `prf`: o segredo que a passkey devolveu depois da digital/rosto. */
  ligarPasskey: { pedido: { id: string; sal: string; prf: ArrayBuffer }; resposta: true };
  desligarPasskey: { pedido: Record<string, never>; resposta: true };
  desbloquearComPasskey: { pedido: { id: string; prf: ArrayBuffer }; resposta: Situacao };
  /** A senha foi trocada em outro aparelho: este passa a usar a mesma. */
  adotarSenha: { pedido: { senha: string }; resposta: true };
  vazio: { pedido: Record<string, never>; resposta: boolean };
  importarLegado: { pedido: { bytes: ArrayBuffer; nome: string }; resposta: ResumoImportacao };
  gravarExemplo: { pedido: { pacientes: PacienteExemplo[] }; resposta: true };
  listarPacientes: { pedido: Record<string, never>; resposta: PacienteLista[] };
  exportarBackup: {
    pedido: Record<string, never>;
    resposta: { bytes: ArrayBuffer; criadoEm: string };
  };
  ultimoBackup: { pedido: Record<string, never>; resposta: string | null };
  /** Só o cabeçalho: a data do backup, para mostrar antes de pedir a senha. */
  /** `suporte`: o backup tem a cópia para a chave mestra (dá para recuperar sem a senha). */
  lerBackup: { pedido: { bytes: ArrayBuffer }; resposta: { criadoEm: string; suporte: boolean } };
  /** Troca TUDO o que está no aparelho pelo backup. Funciona também sem banco (aparelho novo). */
  /** Com `suporte`, `senha` é a provisória do suporte e o backup volta com a senha `nova`. */
  restaurarBackup: {
    pedido: { bytes: ArrayBuffer; senha: string; suporte?: { texto: string; nova: string } };
    resposta: Situacao;
  };
  obterPaciente: { pedido: { id: string }; resposta: FichaPaciente | null };
  criarPaciente: { pedido: { dados: DadosPaciente }; resposta: string };
  editarPaciente: { pedido: { id: string; dados: DadosPaciente }; resposta: true };
  arquivarPaciente: { pedido: { id: string }; resposta: true };
  criarSessao: { pedido: { pacienteId: string; dados: DadosSessao }; resposta: string };
  editarSessao: { pedido: { id: string; dados: DadosSessao }; resposta: true };
  arquivarSessoes: { pedido: { ids: string[] }; resposta: true };
  marcarPagas: { pedido: { ids: string[]; paga: boolean }; resposta: true };
  definirValor: { pedido: { ids: string[]; centavos: number | null }; resposta: true };
  obterFormulario: {
    pedido: { pacienteId: string; tipo: TipoFormulario };
    resposta: Formulario;
  };
  salvarFormulario: {
    pedido: { pacienteId: string; tipo: TipoFormulario; valores: Record<string, ValorCampo> };
    resposta: true;
  };
  palavrasFrequentes: {
    pedido: { ano?: string; pacienteId?: string };
    resposta: { palavra: string; sessoes: number }[];
  };
  palavrasIgnoradas: { pedido: Record<string, never>; resposta: string[] };
  salvarPalavrasIgnoradas: { pedido: { palavras: string[] }; resposta: true };
  exportarPlanilha: {
    pedido: { tipo: TipoPlanilha; filtro: FiltroPlanilha };
    resposta: { nome: string; csv: string; linhas: number };
  };
  importarPlanilhaPacientes: { pedido: { texto: string }; resposta: ResultadoPlanilha };
  marcarPresenca: { pedido: { ids: string[]; presenca: Presenca | null }; resposta: true };
  listarLixeira: { pedido: Record<string, never>; resposta: ItemLixeira[] };
  restaurarDaLixeira: { pedido: { tipo: ItemLixeira['tipo']; id: string }; resposta: true };
  lerRascunho: { pedido: { nome: string }; resposta: { dados: unknown; salvoEm: string } | null };
  salvarRascunho: { pedido: { nome: string; dados: unknown }; resposta: true };
  obterProfissional: { pedido: Record<string, never>; resposta: DadosProfissional | null };
  salvarProfissional: { pedido: { dados: DadosProfissional }; resposta: true };
  obterImagens: { pedido: Record<string, never>; resposta: Partial<Record<TipoImagem, Imagem>> };
  salvarImagem: { pedido: { tipo: TipoImagem; imagem: Imagem }; resposta: true };
  removerImagem: { pedido: { tipo: TipoImagem }; resposta: true };
  registrarDocumento: { pedido: { pacienteId: string; dados: DadosDocumento }; resposta: string };
  syncSituacao: { pedido: Record<string, never>; resposta: SituacaoSync };
  syncNuvemTemConsultorio: { pedido: Nuvem; resposta: boolean };
  /** Primeiro aparelho: cria o consultório na nuvem com a senha deste aparelho. */
  syncCriar: { pedido: Nuvem & { senha: string; nome: string }; resposta: SituacaoSync };
  syncRodar: { pedido: Nuvem; resposta: Resumo };
  /**
   * Aparelho novo (ou que troca os dados dele pelos da nuvem): entra no consultório. Com `palavras`,
   * entra pelo kit (senha esquecida) e `senha` vira a senha nova do consultório.
   */
  syncEntrar: {
    pedido: Nuvem & { senha: string; palavras?: string; nome: string };
    resposta: Situacao;
  };
  syncDesligar: { pedido: Record<string, never>; resposta: true };
  /** Aparelho perdido: chave nova do consultório, sem ele. Pede a senha deste aparelho. */
  syncDesligarAparelho: {
    pedido: Nuvem & { aparelho: string; senha: string };
    resposta: SituacaoSync;
  };
  conflitos: { pedido: Record<string, never>; resposta: ConflitoTela[] };
  resolverConflito: {
    pedido: { tabela: string; registro: string; campo: string; texto: string | null };
    resposta: true;
  };
};

export type TipoPedido = keyof Pedidos;

export type Mensagem = {
  [T in TipoPedido]: { id: number; tipo: T; dados: Pedidos[T]['pedido'] };
}[TipoPedido];

export type Retorno =
  | { id: number; ok: true; resultado: unknown }
  | {
      id: number;
      ok: false;
      codigo: string;
      mensagem: string;
      /** Erros por campo, quando o formulário tem dados inválidos. */
      campos?: Record<string, string>;
    };
