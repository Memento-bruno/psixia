// Mensagens entre a tela e o Web Worker que guarda o banco. A chave do banco só existe dentro do
// worker; a tela nunca a vê.

import type { DiaDiario, ModeloTarefa, Presenca } from '@psixia/core';
import type { Previa } from '@psixia/legacy-import';
import type { Resumo } from '@psixia/sync';
import type { Campanha, Categoria, Contato, EstadoCampanhas } from '../app/campanhas';
import type { Despesa } from '../app/despesas';
import type { ConfigWhatsApp } from '../app/whatsappApi';
import type { TipoPronto } from '../documentos/prontos';
import type { AgendaExterna } from './agendaExterna';
import type { ApagadoDoBanco } from './apagarDados';
import type { EnvelopeParaEnviar, RespostaDaCaixa, SituacaoArea } from './areaPaciente';
import type { Decisao, NovoPedido, PedidoPaciente, ResultadoRecebimento } from './envelope';

/** O que falta ir para a nuvem antes de apagar este navegador. */
export type ProntoParaSair = {
  /** O aparelho sincroniza com a conta (sem isso, os dados só existem aqui). */
  ligada: boolean;
  /** Alterações deste aparelho que ainda não foram para a nuvem (inclui a fila não carimbada). */
  pendentes: number;
  /** Um retrato (cópia inteira) ou um cofre novo pedidos e ainda não enviados. */
  retratoPendente: boolean;
  cofrePendente: boolean;
};

import type { PreferenciasEvolucao } from '../app/evolucao';
import type {
  ConfigAgendaPublica,
  LinkAgenda,
  MudancasAgenda,
  PedidoDoServidor,
} from './agendaPublica';
// Grupo F (06/11): lista de espera, autorizações dos convênios e preferências do atendimento.
import type { Autorizacao, DadosAutorizacao } from './autorizacoes';
import type {
  Acompanhamento,
  DadosAlianca,
  DadosHoraSupervisao,
  DadosMeta,
  HoraSupervisao,
  Meta,
  PontoAlianca,
} from './clinico';
import type { PacienteExemplo, PacienteLista } from './consultas';
import type { Atendimento, DadosConvenio, TipoPaciente } from './convenios';
import type { ConfigFiscal, Formacao, PedidoDespesa, PedidoFormacao } from './despesas';
import type { FiltroPlanilha, TipoPlanilha } from './exportar';
import type { IdsPagamento } from './fiscal';
import type { Formulario, QualModelo, ValorCampo } from './formularios';
import type { Identidade } from './identidade';
import type { DadosEspera, Espera } from './listaEspera';
import type { ItemLixeira } from './lixeira';
import type { DadosCampo, ModeloEditor, ResumoModelo } from './modelos';
import type { DadosModeloDocumento, ModeloDocumento } from './modelosDocumento';
import type { DadosPaciente, FichaPaciente } from './pacientes';
import type { NovoPacote, Pacote, Parcela } from './pacotes';
import type { PedidosConformidade } from './pedidosConformidade';
import type { PedidoHorario, SituacaoPedido } from './pedidosHorario';
import type { PerfilGoogle } from './perfilGoogle';
import type { ResultadoPlanilha } from './planilhaPacientes';
import type { PreferenciasAtendimento } from './preferenciasAtendimento';
import type {
  DadosEmitidos,
  DadosPix,
  DadosProfissional,
  DocumentoEmitido,
  FormaEntrega,
  Imagem,
  RegistroDocumento,
  TipoImagem,
} from './profissional';
import type {
  Aplicacao,
  DadosAplicacao,
  DadosQuestionario,
  Questionario,
  ResumoQuestionario,
} from './questionarios';
import type { ContatoRede, DadosContatoRede } from './rede';
import type { ConteudoRelatorio, OpcoesRelatorio } from './relatorio';
import type { ContaAgenda, ReservaAgenda, ReservaDoServidor } from './reservaAgenda';
import type { DadosSessao } from './sessoes';
import type { ConflitoTela, SituacaoSync } from './sincronia';
import type { VozesTranscricao } from './transcricao';
import type { Tratamento } from './tratamento';

export type Provedor = 'google' | 'microsoft';
type Nuvem = { provedor: Provedor; token: string };

export type Situacao = 'novo' | 'bloqueado' | 'aberto';

/** Como este aparelho abre: pela conta (ADR 0018) ou, se é de antes de 28/10, pela senha. */
export type ModoDeEntrada = { modo: 'conta'; provedor: Provedor } | { modo: 'senha' };

export type ResumoImportacao = {
  ok: boolean;
  pacientes: number;
  sessoes: number;
  jaImportado: boolean;
  /** Texto do relatório de conferência (só contagens e totais). */
  texto: string;
  /**
   * Para conferir na tela (importar num consultório que já tinha pacientes): CPFs repetidos e
   * códigos trocados, um por linha.
   */
  conferir?: string[];
};

// Prontuário e LGPD (grupo G): os pedidos ficam em pedidosConformidade.ts.
export type Pedidos = PedidosConformidade & {
  situacao: { pedido: Record<string, never>; resposta: Situacao };
  /** `null`: aparelho novo, sem banco. */
  modoDeEntrada: { pedido: Record<string, never>; resposta: ModoDeEntrada | null };
  /**
   * Entra pela conta Google ou Microsoft: abre este aparelho, baixa o consultório da conta (aparelho
   * novo) ou começa um consultório vazio (conta sem dados do Psixia). `senha`: consultório antigo,
   * que ainda abre com a senha (só na primeira vez). `substituir`: troca os dados daqui pelos da
   * conta. `recomecar`: a conta tem um consultório que não terminou de ser criado (sem retrato,
   * erro `consultorio_incompleto`) e a psicóloga escolheu começar de novo nela, a partir daqui.
   */
  entrarComConta: {
    pedido: Nuvem & { nome: string; senha?: string; substituir?: boolean; recomecar?: boolean };
    resposta: Situacao;
  };
  /** Aparelho de antes de 28/10, aberto com a senha: passa a entrar pela conta. */
  passarParaConta: { pedido: Nuvem & { nome: string }; resposta: true };
  /** A renovação do acesso à conta, guardada no banco cifrado (para não entrar a cada abertura). */
  renovacaoDaConta: { pedido: Record<string, never>; resposta: string | null };
  guardarRenovacaoDaConta: { pedido: { renovacao: string | null }; resposta: true };
  /**
   * A renovação do acesso de enviar e-mail das campanhas (06/11: saiu do sessionStorage), só neste
   * aparelho, no banco cifrado.
   */
  renovacaoDoEmail: { pedido: { provedor: Provedor }; resposta: string | null };
  guardarRenovacaoDoEmail: {
    pedido: { provedor: Provedor; renovacao: string | null };
    resposta: true;
  };
  /**
   * Só no build dos testes de tela: monta um aparelho como os de antes de 28/10 (banco com senha
   * e, com `token`, o consultório na nuvem também com senha).
   */
  legadoParaTeste: {
    pedido: { senha: string; provedor?: Provedor; token?: string; nome: string };
    resposta: Situacao;
  };
  /**
   * Só no build dos testes de tela: os arquivos do banco no aparelho (o cofre fica de fora). Com
   * `antigo`, passa o banco aberto para o arquivo de antes da troca de chave; com `queda`, a
   * próxima troca de chave para nesse ponto, como se a aba fechasse ali.
   */
  arquivosParaTeste: {
    pedido: { antigo?: boolean; queda?: 'copia' | 'cofre' | null };
    resposta: string[];
  };
  /** Só aparelhos de antes de 28/10: a senha abre uma vez, e depois o app passa para a conta. */
  desbloquear: { pedido: { senha: string }; resposta: Situacao };
  bloquear: { pedido: Record<string, never>; resposta: Situacao };
  /** O que este aparelho ainda não mandou para a nuvem (para "Sair e limpar este navegador"). */
  prontoParaSair: { pedido: Record<string, never>; resposta: ProntoParaSair };
  /**
   * Apaga o banco e o cofre DESTE navegador (o OPFS inteiro do app). Nunca toca na nuvem. Sem
   * `mesmoComPendencias`, recusa se ainda houver algo deste aparelho sem ir para a nuvem.
   */
  sairLimpando: { pedido: { mesmoComPendencias: boolean }; resposta: true };
  /** A chave do banco aberto, para a aba reabrir sozinha ao recarregar (F5). */
  chaveDaAba: { pedido: Record<string, never>; resposta: ArrayBuffer };
  abrirPelaAba: { pedido: { chave: ArrayBuffer }; resposta: Situacao };
  /** Passkeys ligadas neste aparelho (sem segredo nenhum): servem à tela de bloqueio. */
  passkeys: {
    pedido: Record<string, never>;
    resposta: { id: string; sal: string; criadoEm: string }[];
  };
  /** `prf`: o segredo que a passkey devolveu depois da digital/rosto. */
  ligarPasskey: { pedido: { id: string; sal: string; prf: ArrayBuffer }; resposta: true };
  desligarPasskey: { pedido: Record<string, never>; resposta: true };
  desbloquearComPasskey: { pedido: { id: string; prf: ArrayBuffer }; resposta: Situacao };
  vazio: { pedido: Record<string, never>; resposta: boolean };
  importarLegado: { pedido: { bytes: ArrayBuffer; nome: string }; resposta: ResumoImportacao };
  /** Antes de importar: o que o arquivo tem de igual ao consultório (nada é gravado). */
  previaImportacao: { pedido: { bytes: ArrayBuffer }; resposta: Previa };
  gravarExemplo: { pedido: { pacientes: PacienteExemplo[] }; resposta: true };
  /** O banco de exemplo (100 pacientes inventados, sessões até `hoje`), pelo caminho da importação. */
  carregarExemplo: { pedido: { hoje: string }; resposta: ResumoImportacao };
  /**
   * Tutorial (09/12): troca, só em memória, para um consultório inventado; o de verdade fica
   * guardado e intocado. Devolve o paciente inventado mais completo (para mostrar a ficha).
   */
  entrarTutorial: { pedido: { hoje: string }; resposta: { paciente: string | null } };
  /** Fim do tutorial: volta ao banco de verdade, levando (se pedido) o paciente cadastrado nele. */
  sairTutorial: {
    pedido: { levarPaciente?: string };
    resposta: { levado: string | null; erro?: string };
  };
  /** Quantos pacientes e sessões este consultório tem (incluindo a lixeira). */
  contarDados: { pedido: Record<string, never>; resposta: ApagadoDoBanco };
  /**
   * Apaga todos os dados de pacientes e troca a cópia da nuvem pelo consultório vazio (os outros
   * aparelhos ficam vazios na próxima sincronização). As configurações ficam.
   */
  apagarDados: { pedido: Nuvem & { nome: string }; resposta: ApagadoDoBanco };
  listarPacientes: { pedido: Record<string, never>; resposta: PacienteLista[] };
  /** Regra dos 90 dias sem vir: devolve quantos passaram para inativo. */
  inativarAusentes: { pedido: { hoje: string }; resposta: number };
  exportarBackup: {
    pedido: Record<string, never>;
    resposta: { bytes: ArrayBuffer; criadoEm: string };
  };
  ultimoBackup: { pedido: Record<string, never>; resposta: string | null };
  /** Só o cabeçalho: a data do backup e, se ele abre pela conta, qual. */
  lerBackup: {
    pedido: { bytes: ArrayBuffer };
    resposta: { criadoEm: string; pelaConta: Provedor | null };
  };
  /**
   * Troca TUDO o que está no aparelho pelo backup, e o consultório da conta recomeça a partir dele
   * (os outros aparelhos trocam os dados também). Funciona também sem banco (aparelho novo).
   * `senha`: só backups de antes de 28/10.
   */
  restaurarBackup: {
    pedido: Nuvem & { bytes: ArrayBuffer; senha?: string; nome: string };
    resposta: Situacao;
  };
  obterPaciente: { pedido: { id: string }; resposta: FichaPaciente | null };
  criarPaciente: {
    pedido: { dados: DadosPaciente; errosExtras?: Record<string, string> | undefined };
    resposta: string;
  };
  editarPaciente: {
    pedido: { id: string; dados: DadosPaciente; errosExtras?: Record<string, string> | undefined };
    resposta: true;
  };
  arquivarPaciente: { pedido: { id: string }; resposta: true };
  criarSessao: { pedido: { pacienteId: string; dados: DadosSessao }; resposta: string };
  editarSessao: { pedido: { id: string; dados: DadosSessao }; resposta: true };
  /** Os links do Meet que o Google Agenda criou; responde quantas sessões mudaram. */
  guardarLinksReuniao: {
    pedido: { links: { sessaoId: string; link: string }[] };
    resposta: number;
  };
  arquivarSessoes: { pedido: { ids: string[] }; resposta: true };
  marcarPagas: {
    pedido: { ids: string[]; paga: boolean; pagoEm?: string | null };
    resposta: true;
  };
  // ─── Grupo fiscal (06/11): pacotes, Pix e Receita Saúde ───
  listarPacotes: { pedido: { pacienteId: string }; resposta: Pacote[] };
  criarPacote: { pedido: { pacienteId: string; dados: NovoPacote }; resposta: string };
  encerrarPacote: { pedido: { id: string; encerrado: boolean }; resposta: true };
  apagarPacote: { pedido: { id: string }; resposta: true };
  marcarParcelas: {
    pedido: { ids: string[]; paga: boolean; pagoEm?: string | null };
    resposta: true;
  };
  obterParcela: { pedido: { id: string }; resposta: Parcela | null };
  obterPix: { pedido: Record<string, never>; resposta: DadosPix };
  salvarPix: { pedido: { dados: DadosPix }; resposta: true };
  marcarLancadoReceitaSaude: { pedido: { ids: IdsPagamento; em: string | null }; resposta: true };
  definirDataPagamento: { pedido: { ids: IdsPagamento; data: string }; resposta: true };
  // NFS-e emitida (grupo meet-nfse): o número da nota; vazio desmarca.
  marcarNfseEmitida: {
    pedido: { ids: IdsPagamento; numero: string | null; em: string };
    resposta: true;
  };
  definirValor: { pedido: { ids: string[]; centavos: number | null }; resposta: true };
  obterFormulario: {
    pedido: { pacienteId: string; modelo: QualModelo };
    resposta: Formulario;
  };
  salvarFormulario: {
    pedido: { pacienteId: string; modelo: QualModelo; valores: Record<string, ValorCampo> };
    resposta: true;
  };
  listarModelos: { pedido: Record<string, never>; resposta: ResumoModelo[] };
  obterModelo: { pedido: { id: string }; resposta: ModeloEditor | null };
  criarModelo: { pedido: { nome: string }; resposta: string };
  renomearModelo: { pedido: { id: string; nome: string }; resposta: true };
  arquivarModelo: { pedido: { id: string; arquivar: boolean }; resposta: true };
  criarSecao: { pedido: { modeloId: string; titulo: string }; resposta: string };
  renomearSecao: { pedido: { id: string; titulo: string }; resposta: true };
  arquivarSecao: { pedido: { id: string; arquivar: boolean }; resposta: true };
  /** Põe a seção antes de `antesDe` (ou no fim, com `null`). */
  moverSecao: { pedido: { id: string; antesDe: string | null }; resposta: true };
  criarCampo: { pedido: { secaoId: string; dados: DadosCampo }; resposta: string };
  editarCampo: { pedido: { id: string; dados: DadosCampo }; resposta: true };
  arquivarCampo: { pedido: { id: string; arquivar: boolean }; resposta: true };
  excluirCampo: { pedido: { id: string }; resposta: true };
  moverCampo: {
    pedido: { id: string; secaoId: string; antesDe: string | null };
    resposta: true;
  };
  palavrasFrequentes: {
    pedido: { ano?: string; mes?: string; mesAte?: string; pacienteId?: string };
    resposta: { palavra: string; sessoes: number }[];
  };
  palavrasIgnoradas: { pedido: Record<string, never>; resposta: string[] };
  /** Configurações › Transcrição: de quem é a voz transcrita. */
  vozesTranscricao: { pedido: Record<string, never>; resposta: VozesTranscricao };
  salvarVozesTranscricao: { pedido: { vozes: VozesTranscricao }; resposta: true };
  /** Tipos de paciente e convênios/plataformas (Configurações > Tipos de paciente e convênios). */
  obterAtendimento: { pedido: Record<string, never>; resposta: Atendimento };
  salvarTiposPaciente: { pedido: { tipos: TipoPaciente[] }; resposta: true };
  salvarConvenio: { pedido: { id: string | null; dados: DadosConvenio }; resposta: string };
  excluirConvenio: { pedido: { id: string }; resposta: true };
  // Questionários com pontuação (escalas e inventários).
  listarQuestionarios: { pedido: Record<string, never>; resposta: ResumoQuestionario[] };
  obterQuestionario: { pedido: { id: string }; resposta: Questionario | null };
  criarQuestionario: {
    pedido: { origem?: string; dados?: DadosQuestionario };
    resposta: string;
  };
  salvarQuestionario: { pedido: { id: string; dados: DadosQuestionario }; resposta: true };
  arquivarQuestionario: { pedido: { id: string; arquivar: boolean }; resposta: true };
  excluirQuestionario: { pedido: { id: string }; resposta: true };
  listarAplicacoes: { pedido: { pacienteId: string }; resposta: Aplicacao[] };
  obterAplicacao: { pedido: { id: string }; resposta: Aplicacao | null };
  salvarAplicacao: {
    pedido: {
      id: string | null;
      questionarioId: string;
      pacienteId: string;
      dados: DadosAplicacao;
    };
    resposta: string;
  };
  excluirAplicacao: { pedido: { id: string }; resposta: true };
  // Envelope cifrado (ADR 0026): o paciente responde de casa pelo link.
  criarPedidoPaciente: {
    pedido: NovoPedido;
    resposta: { id: string; fragmento: string; expiraEm: string; para: string; de: string };
  };
  linkDoPedido: {
    pedido: { id: string };
    resposta: { fragmento: string; para: string; de: string; expiraEm: string };
  };
  listarPedidosPaciente: { pedido: { pacienteId: string }; resposta: PedidoPaciente[] };
  cancelarPedidoPaciente: { pedido: { id: string }; resposta: true };
  apagarPedidoPaciente: { pedido: { id: string }; resposta: true };
  receberRespostas: { pedido: { texto: string }; resposta: ResultadoRecebimento[] };
  decidirCampos: {
    pedido: { pedidoId: string; decisoes: Record<string, Decisao> };
    resposta: true;
  };
  diarioDoPaciente: { pedido: { pacienteId: string }; resposta: DiaDiario[] };
  tarefasDaBiblioteca: { pedido: Record<string, never>; resposta: ModeloTarefa[] };
  salvarTarefas: { pedido: { tarefas: ModeloTarefa[] }; resposta: true };
  salvarPalavrasIgnoradas: { pedido: { palavras: string[] }; resposta: true };
  // Clínico (06/11): metas do plano, nota por sessão, aliança, supervisão e modelo de evolução.
  listarMetas: { pedido: { pacienteId: string }; resposta: Meta[] };
  salvarMeta: {
    pedido: { id: string | null; pacienteId: string; dados: DadosMeta; origem?: string };
    resposta: string;
  };
  criarMetas: {
    pedido: { pacienteId: string; metas: DadosMeta[]; origem: string };
    resposta: string[];
  };
  excluirMeta: { pedido: { id: string }; resposta: true };
  acompanhamentoDaSessao: { pedido: { sessaoId: string }; resposta: Acompanhamento };
  salvarAcompanhamento: {
    pedido: {
      sessaoId: string;
      notas: Record<string, number | null>;
      alianca?: DadosAlianca | null;
    };
    resposta: true;
  };
  listarAliancas: { pedido: { pacienteId: string }; resposta: PontoAlianca[] };
  listarHorasSupervisao: { pedido: Record<string, never>; resposta: HoraSupervisao[] };
  salvarHoraSupervisao: {
    pedido: { id: string | null; dados: DadosHoraSupervisao };
    resposta: string;
  };
  excluirHoraSupervisao: { pedido: { id: string }; resposta: true };
  preferenciasEvolucao: { pedido: Record<string, never>; resposta: PreferenciasEvolucao };
  salvarPreferenciasEvolucao: { pedido: { preferencias: PreferenciasEvolucao }; resposta: true };
  /** Campanhas: textos, contatos feitos e quem pediu para não receber mensagens. */
  obterCampanhas: { pedido: Record<string, never>; resposta: EstadoCampanhas };
  salvarCampanha: { pedido: { campanha: Campanha }; resposta: string };
  apagarCampanha: { pedido: { id: string }; resposta: true };
  /** A lista inteira de categorias das campanhas (31/10); devolve a gravada (com os ids novos). */
  salvarCategorias: { pedido: { categorias: Categoria[] }; resposta: Categoria[] };
  registrarContatos: { pedido: { contatos: Contato[] }; resposta: true };
  restaurarSugeridas: { pedido: Record<string, never>; resposta: true };
  definirNaoContatar: { pedido: { pacienteId: string; dia: string | null }; resposta: true };
  salvarWhatsAppApi: { pedido: { config: ConfigWhatsApp | null }; resposta: true };
  exportarPlanilha: {
    pedido: { tipo: TipoPlanilha; filtro: FiltroPlanilha };
    resposta: { nome: string; csv: string; linhas: number };
  };
  importarPlanilhaPacientes: { pedido: { texto: string }; resposta: ResultadoPlanilha };
  moverSessao: { pedido: { id: string; data: string; hora: string }; resposta: true };
  marcarPresenca: { pedido: { ids: string[]; presenca: Presenca | null }; resposta: true };
  listarLixeira: { pedido: Record<string, never>; resposta: ItemLixeira[] };
  restaurarDaLixeira: { pedido: { tipo: ItemLixeira['tipo']; id: string }; resposta: true };
  lerRascunho: { pedido: { nome: string }; resposta: { dados: unknown; salvoEm: string } | null };
  salvarRascunho: { pedido: { nome: string; dados: unknown }; resposta: true };
  obterProfissional: { pedido: Record<string, never>; resposta: DadosProfissional | null };
  salvarProfissional: { pedido: { dados: DadosProfissional }; resposta: true };
  obterArrumacao: { pedido: Record<string, never>; resposta: unknown };
  salvarArrumacao: { pedido: { arrumacao: unknown }; resposta: true };
  listarModelosDocumento: { pedido: Record<string, never>; resposta: ModeloDocumento[] };
  obterModeloDocumento: { pedido: { id: string }; resposta: ModeloDocumento | null };
  modeloDocumentoAtivo: {
    pedido: { tipo: 'recibo' | 'declaracao' | TipoPronto };
    resposta: ModeloDocumento | null;
  };
  salvarModeloDocumento: { pedido: { dados: DadosModeloDocumento; id?: string }; resposta: string };
  arquivarModeloDocumento: { pedido: { id: string; arquivar: boolean }; resposta: true };
  obterTratamento: { pedido: Record<string, never>; resposta: Tratamento };
  salvarTratamento: { pedido: Tratamento; resposta: true };
  obterIdentidade: { pedido: Record<string, never>; resposta: Identidade };
  salvarIdentidade: { pedido: Identidade; resposta: true };
  obterAgendasExternas: { pedido: Record<string, never>; resposta: AgendaExterna[] };
  salvarAgendaExterna: { pedido: { agenda: AgendaExterna }; resposta: true };
  desligarAgendaExterna: { pedido: { provedor: Provedor }; resposta: true };
  obterImagens: { pedido: Record<string, never>; resposta: Partial<Record<TipoImagem, Imagem>> };
  salvarImagem: { pedido: { tipo: TipoImagem; imagem: Imagem }; resposta: true };
  removerImagem: { pedido: { tipo: TipoImagem }; resposta: true };
  // ─── Despesas, impostos e formação (grupo B, 06/11/2026) ───
  listarDespesas: { pedido: { ano?: string }; resposta: Despesa[] };
  salvarDespesa: { pedido: PedidoDespesa; resposta: string };
  excluirDespesa: { pedido: { id: string }; resposta: true };
  lancarRecorrentes: { pedido: { mes: string }; resposta: number };
  obterArquivo: { pedido: { id: string }; resposta: { mime: string; bytes: Uint8Array } | null };
  listarFormacoes: { pedido: Record<string, never>; resposta: Formacao[] };
  salvarFormacao: { pedido: PedidoFormacao; resposta: string };
  excluirFormacao: { pedido: { id: string }; resposta: true };
  obterFiscal: { pedido: Record<string, never>; resposta: ConfigFiscal };
  salvarFiscal: { pedido: { config: ConfigFiscal }; resposta: true };
  /** Tipos de atendimento fora do Carnê-Leão (convênios e plataformas, se a psicóloga não incluir). */
  tiposForaDoCarneLeao: { pedido: Record<string, never>; resposta: string[] };
  pacoteContador: {
    pedido: { ano: string; mes?: string };
    resposta: { nome: string; bytes: Uint8Array };
  };
  registrarDocumento: {
    pedido: {
      pacienteId: string;
      dados: DadosEmitidos;
      modelo?: { id: string; versao: number };
      registro?: RegistroDocumento;
    };
    resposta: string;
  };
  listarDocumentosEmitidos: { pedido: { pacienteId: string }; resposta: DocumentoEmitido[] };
  obterDocumentoEmitido: {
    pedido: { id: string };
    resposta: { numero: string | null; dados: DadosEmitidos } | null;
  };
  // ─── Documentos no padrão do CFP: registro, assinatura e rede (grupo C) ───
  registrarEntrega: {
    pedido: { id: string; entrega: { em: string; a: string; forma: FormaEntrega } | null };
    resposta: true;
  };
  registrarDevolutiva: {
    pedido: { id: string; devolutiva: { em: string | null; obs: string } | null };
    resposta: true;
  };
  anexarAssinado: { pedido: { id: string; pdf: Uint8Array }; resposta: true };
  removerAssinado: { pedido: { id: string }; resposta: true };
  obterAssinado: {
    pedido: { id: string };
    resposta: { nome: string; bytes: Uint8Array } | null;
  };
  listarRede: { pedido: Record<string, never>; resposta: ContatoRede[] };
  obterContatoRede: { pedido: { id: string }; resposta: ContatoRede | null };
  salvarContatoRede: { pedido: { dados: DadosContatoRede; id?: string }; resposta: string };
  arquivarContatoRede: { pedido: { id: string; arquivar: boolean }; resposta: true };
  excluirContatoRede: { pedido: { id: string }; resposta: true };
  conteudoRelatorio: {
    pedido: { pacienteId: string; modelo: QualModelo; opcoes: OpcoesRelatorio };
    resposta: ConteudoRelatorio;
  };
  syncSituacao: { pedido: Record<string, never>; resposta: SituacaoSync };
  syncNuvemTemConsultorio: { pedido: Nuvem; resposta: boolean };
  /** `pesado: false`: o trabalho que trava o banco (retrato, registro da importação) fica para depois. */
  syncRodar: { pedido: Nuvem & { pesado?: boolean | undefined }; resposta: Resumo };
  /**
   * A conta do acesso é a do consultório deste aparelho? Erro `outra_conta` se não for (antes de
   * guardar a renovação de um login novo).
   */
  syncConferirConta: { pedido: Nuvem; resposta: true };
  /** Aparelho perdido ou roubado: deixa de valer no consultório e não abre mais pela conta. */
  syncDesligarAparelho: {
    pedido: Nuvem & { aparelho: string };
    resposta: SituacaoSync;
  };
  /**
   * Logo depois de abrir pela digital ou pela senha (que abrem sem a conta): se este aparelho foi
   * desligado em outro, apaga os dados daqui e responde o erro `apagado`. Senão, `false`.
   */
  conferirDesligado: { pedido: Nuvem; resposta: false };
  conflitos: { pedido: Record<string, never>; resposta: ConflitoTela[] };
  resolverConflito: {
    pedido: { tabela: string; registro: string; campo: string; texto: string | null };
    resposta: true;
  };
  // ─── Grupo F: agenda, WhatsApp e convênios (06/11) ───
  /** O paciente confirmou a sessão a marcar (ou desfez). */
  marcarConfirmada: { pedido: { ids: string[]; confirmada: boolean }; resposta: true };
  listarEspera: { pedido: Record<string, never>; resposta: Espera[] };
  salvarEspera: { pedido: { id: string | null; dados: DadosEspera }; resposta: string };
  /** `dia` nulo: volta para a lista. `pacienteId`: a pessoa virou paciente. */
  resolverEspera: {
    pedido: { id: string; dia: string | null; pacienteId?: string | null };
    resposta: true;
  };
  marcarAvisadoEspera: { pedido: { id: string; dia: string }; resposta: true };
  excluirEspera: { pedido: { id: string }; resposta: true };
  listarAutorizacoes: { pedido: { pacienteId?: string }; resposta: Autorizacao[] };
  salvarAutorizacao: { pedido: { id: string | null; dados: DadosAutorizacao }; resposta: string };
  excluirAutorizacao: { pedido: { id: string }; resposta: true };
  obterPreferencias: { pedido: Record<string, never>; resposta: PreferenciasAtendimento };
  salvarPreferencias: {
    pedido: { mudancas: Partial<PreferenciasAtendimento> };
    resposta: PreferenciasAtendimento;
  };
  // ─── Agenda pública (ADR 0028, 15/11) ───
  obterAgendaPublica: { pedido: Record<string, never>; resposta: ConfigAgendaPublica | null };
  prepararAgendaPublica: {
    pedido: { apelido: string; titulo: ConfigAgendaPublica['titulo'] };
    resposta: ConfigAgendaPublica;
  };
  salvarAgendaPublica: { pedido: { mudancas: MudancasAgenda }; resposta: ConfigAgendaPublica };
  criarLinkAgenda: { pedido: { nome: string }; resposta: LinkAgenda };
  mudarLinkAgenda: {
    pedido: { id: string; acao: 'ligar' | 'desligar' | 'gerar_de_novo' | 'apagar' };
    resposta: ConfigAgendaPublica;
  };
  esquecerAgendaPublica: { pedido: Record<string, never>; resposta: true };
  assinarPedidoAgenda: {
    pedido: { acao: 'criar' | 'publicar' | 'excluir' | 'buscar'; corpo: string; ts: number };
    resposta: { apelido: string; assinatura: string };
  };
  receberPedidosAgenda: {
    pedido: { pedidos: PedidoDoServidor[] };
    resposta: { tratados: string[]; novos: number; recusados: number };
  };
  listarPedidosHorario: { pedido: Record<string, never>; resposta: PedidoHorario[] };
  contarPedidosNovos: { pedido: Record<string, never>; resposta: number };
  cadastrarDoPedido: { pedido: { id: string }; resposta: { pacienteId: string; jaEra: boolean } };
  marcarPedidoHorario: {
    pedido: {
      id: string;
      situacao: SituacaoPedido;
      sessaoId?: string | undefined;
      pacienteId?: string | undefined;
    };
    resposta: PedidoHorario;
  };
  // ─── Reserva automática (ADR 0028, fase 7) ───
  contasParaAvisar: {
    pedido: Record<string, never>;
    resposta: { liberar: string[]; revogar: string[] };
  };
  contasAvisadas: { pedido: { liberar: string[]; revogar: string[] }; resposta: true };
  contasDoPaciente: { pedido: { pacienteId: string }; resposta: ContaAgenda[] };
  mudarLiberacao: { pedido: { pacienteId: string; liberar: boolean }; resposta: ContaAgenda[] };
  receberReservasAgenda: {
    pedido: { reservas: ReservaDoServidor[] };
    resposta: {
      vistas: { id: string; ate: 1 | 2 }[];
      novas: number;
      conflitos: number;
      canceladas: number;
      criadas: { id: string; data: string; minuto: number; duracaoMin: number }[];
    };
  };
  listarReservasAgenda: { pedido: { desde: string }; resposta: ReservaAgenda[] };
  // ─── Área do paciente (ADR 0029): o cartão na ficha ───
  situacaoArea: { pedido: { pacienteId: string }; resposta: SituacaoArea };
  convidarArea: {
    pedido: { pacienteId: string };
    resposta: { id: string; fragmento: string; para: string; de: string; expiraEm: string };
  };
  liberarNaArea: { pedido: Omit<NovoPedido, 'naArea' | 'meuCadastro'>; resposta: { id: string } };
  recolherDaArea: { pedido: { id: string }; resposta: true };
  desligarArea: { pedido: { pacienteId: string }; resposta: true };
  // ─── Área do paciente (ADR 0029): a caixa de passagem, na mesma busca ───
  envelopesParaEnviar: { pedido: { limite: number }; resposta: EnvelopeParaEnviar[] };
  marcarEntregues: { pedido: { ids: string[] }; resposta: true };
  receberCaixaDaAgenda: {
    pedido: { respostas: RespostaDaCaixa[] };
    resposta: { tratados: string[]; resultados: ResultadoRecebimento[]; ligados: number };
  };
  marcarConflitoReserva: { pedido: { id: string }; resposta: true };
  resolverConflitoReserva: { pedido: { id: string }; resposta: true };
  // ─── Perfil no Google (briefing 2, 06/11) ───
  obterPerfilGoogle: { pedido: Record<string, never>; resposta: PerfilGoogle };
  salvarPerfilGoogle: { pedido: { mudancas: Partial<PerfilGoogle> }; resposta: PerfilGoogle };
};

export type TipoPedido = keyof Pedidos;

export type Mensagem = {
  [T in TipoPedido]: { id: number; tipo: T; dados: Pedidos[T]['pedido'] };
}[TipoPedido];

export type Retorno =
  | {
      id: number;
      ok: true;
      resultado: unknown;
      /** O pedido gravou algo que vai para a nuvem (a sincronização roda logo depois). */
      gravou?: true;
    }
  | {
      id: number;
      ok: false;
      codigo: string;
      mensagem: string;
      /** Erros por campo, quando o formulário tem dados inválidos. */
      campos?: Record<string, string>;
    };
