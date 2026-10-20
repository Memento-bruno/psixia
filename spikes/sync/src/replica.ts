// Uma cópia local dos dados (um aparelho). Guarda o REGISTRO de alterações campo a campo;
// o valor de cada campo é calculado a partir dele.
//
// Regra geral (último que escreveu vence, por carimbo HLC): telefone, e-mail, valor da sessão...
// Regra do texto clínico: cada alteração anota quais versões do campo o autor estava vendo
// ("bases"). Uma versão só some da tela quando alguém que a viu escreveu por cima. Se dois
// aparelhos editaram sem ver um ao outro, o campo fica com duas "cabeças": as duas versões
// continuam guardadas e a tela avisa o conflito. Nada é descartado em silêncio.
import { type Carimbo, RelogioHibrido } from './hlc';

export type Valor = string | number | null;

export interface Alteracao {
  carimbo: Carimbo;
  tabela: string;
  linha: string;
  coluna: string;
  valor: Valor;
  bases: Carimbo[];
}

export interface EstadoCampo {
  valor: Valor;
  conflito: boolean;
  versoes: { carimbo: Carimbo; valor: Valor }[];
}

const chaveCampo = (a: Pick<Alteracao, 'tabela' | 'linha' | 'coluna'>) =>
  `${a.tabela}/${a.linha}/${a.coluna}`;

export class Replica {
  readonly relogio: RelogioHibrido;
  private readonly registro = new Map<Carimbo, Alteracao>();
  private readonly porCampo = new Map<string, Alteracao[]>();
  private pendentes: Alteracao[] = [];

  constructor(
    readonly no: string,
    private readonly colunasClinicas: ReadonlySet<string>,
    agora?: () => number,
  ) {
    this.relogio = new RelogioHibrido(no, agora);
  }

  editar(tabela: string, linha: string, coluna: string, valor: Valor): Alteracao {
    const campo = { tabela, linha, coluna };
    const alteracao: Alteracao = {
      ...campo,
      carimbo: this.relogio.novo(),
      valor,
      bases: this.cabecas(chaveCampo(campo)).map((a) => a.carimbo),
    };
    this.guardar(alteracao);
    this.pendentes.push(alteracao);
    return alteracao;
  }

  /** Aplica alterações vindas de outro aparelho. Repetir a mesma alteração não muda nada. */
  aplicar(alteracoes: readonly Alteracao[]): void {
    for (const a of alteracoes) {
      if (this.registro.has(a.carimbo)) continue;
      this.relogio.receber(a.carimbo);
      this.guardar(a);
    }
  }

  retirarPendentes(): Alteracao[] {
    const p = this.pendentes;
    this.pendentes = [];
    return p;
  }

  campo(tabela: string, linha: string, coluna: string): EstadoCampo | undefined {
    return this.estadoDe(chaveCampo({ tabela, linha, coluna }), coluna);
  }

  /** Foto completa dos dados, em ordem estável, para comparar aparelhos. */
  estado(): Record<string, EstadoCampo> {
    const saida: Record<string, EstadoCampo> = {};
    for (const chave of [...this.porCampo.keys()].sort()) {
      const coluna = chave.slice(chave.lastIndexOf('/') + 1);
      const e = this.estadoDe(chave, coluna);
      if (e) saida[chave] = e;
    }
    return saida;
  }

  todas(): Alteracao[] {
    return [...this.registro.values()];
  }

  private guardar(a: Alteracao): void {
    this.registro.set(a.carimbo, a);
    const chave = chaveCampo(a);
    const lista = this.porCampo.get(chave) ?? [];
    lista.push(a);
    this.porCampo.set(chave, lista);
  }

  private cabecas(chave: string): Alteracao[] {
    const lista = this.porCampo.get(chave) ?? [];
    const sobrescritas = new Set(lista.flatMap((a) => a.bases));
    return lista
      .filter((a) => !sobrescritas.has(a.carimbo))
      .sort((x, y) => (x.carimbo < y.carimbo ? 1 : -1));
  }

  private estadoDe(chave: string, coluna: string): EstadoCampo | undefined {
    const cabecas = this.cabecas(chave);
    const vencedora = cabecas[0];
    if (!vencedora) return undefined;
    if (!this.colunasClinicas.has(coluna)) {
      return { valor: vencedora.valor, conflito: false, versoes: [] };
    }
    return {
      valor: vencedora.valor,
      conflito: cabecas.length > 1,
      versoes: cabecas.map((a) => ({ carimbo: a.carimbo, valor: a.valor })),
    };
  }
}
