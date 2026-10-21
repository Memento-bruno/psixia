export { instalarCaptura, semCaptura } from './captura';
export { formatarCarimbo, horaDoCarimbo, lerCarimbo, proximoCarimbo } from './hlc';
export {
  type ArquivoRemoto,
  GoogleDrive,
  NuvemSemAcesso,
  OneDrive,
  PastaMemoria,
  type PastaRemota,
} from './nuvem';
export { type ArquivoCofre, type CabecalhoRetrato, PASTA } from './pacote';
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
  cofreDaNuvem,
  configurarAparelhoNovo,
  type Entrada,
  ErroSync,
  esquecerSincronizacao,
  type Identidade,
  identidadeDoAparelho,
  type Resumo,
  Sincronizador,
  ultimaSincronizacao,
} from './sincronizador';
export { CAMPOS_CLINICOS, ehClinica, TABELAS_SYNC } from './tabelas';
