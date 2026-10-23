export { instalarCaptura, semCaptura } from './captura';
export { formatarCarimbo, horaDoCarimbo, lerCarimbo, proximoCarimbo } from './hlc';
export {
  type ArquivoRemoto,
  GoogleDrive,
  NuvemSemAcesso,
  NuvemSemEspaco,
  OneDrive,
  PastaMemoria,
  type PastaRemota,
} from './nuvem';
export { type ArquivoCofre, type CabecalhoRetrato, cofreAutentico, PASTA } from './pacote';
export {
  type Alteracao,
  aplicarRemotas,
  type Conflito,
  carimbar,
  listarConflitos,
  materializar,
  resolverConflito,
  type VersaoConflito,
} from './registro';
export {
  type AmbienteSync,
  baixarConsultorio,
  chaveDaSincronizacao,
  chaveDoKitGuardada,
  cofreConhecido,
  cofreDaNuvem,
  configurarAparelhoNovo,
  type Entrada,
  ErroSync,
  esquecerSincronizacao,
  guardarChaveDoKit,
  type Identidade,
  identidadeDoAparelho,
  pedirCofreNovo,
  type Resumo,
  Sincronizador,
  senhaAlinhada,
  senhaTrocadaEmOutroAparelho,
  ultimaSincronizacao,
} from './sincronizador';
export { CAMPOS_CLINICOS, ehClinica, TABELAS_SYNC } from './tabelas';
