// Tema claro, escuro ou automático (segue o aparelho). Guardado no navegador por enquanto; quando
// as configurações forem para o banco, a escolha vai junto e sincroniza.

export type Tema = 'claro' | 'escuro' | 'automatico';
const CHAVE = 'psieasy.tema';

export function lerTema(): Tema {
  try {
    const t = localStorage.getItem(CHAVE);
    return t === 'claro' || t === 'escuro' ? t : 'automatico';
  } catch {
    return 'automatico';
  }
}

export function aplicarTema(tema: Tema): void {
  const raiz = document.documentElement;
  if (tema === 'automatico') raiz.removeAttribute('data-tema');
  else raiz.setAttribute('data-tema', tema);
  try {
    if (tema === 'automatico') localStorage.removeItem(CHAVE);
    else localStorage.setItem(CHAVE, tema);
  } catch {
    // navegador sem armazenamento: o tema vale só nesta sessão
  }
}

// ─── Cor da clínica (Fase 5) ─────────────────────────────────────────────────────────────────

/** Os quatro tons que a cor da clínica troca, nos dois temas (vêm de `paletaClinica`). */
export type TonsTema = {
  primaria: string;
  primariaForte: string;
  sobrePrimaria: string;
  foco: string;
};
export type CoresClinica = { claro: TonsTema; escuro: TonsTema };

const CHAVE_COR = 'psieasy.cor';
const ID_ESTILO = 'psixia-cor-clinica';

const variaveis = (t: TonsTema) =>
  `--primaria:${t.primaria};--primaria-forte:${t.primariaForte};--sobre-primaria:${t.sobrePrimaria};--foco:${t.foco};`;

/**
 * Troca a cor primária do app pela da clínica, sem tocar nos componentes: só redefine as
 * variáveis de tokens.css, com os mesmos seletores (então claro, escuro e automático continuam
 * valendo). `null` volta para a cor de sempre. A última cor fica guardada neste aparelho só para a
 * tela de senha já abrir com ela; a cor de verdade vem do banco, que sincroniza.
 */
export function aplicarCorClinica(cores: CoresClinica | null): void {
  let estilo = document.getElementById(ID_ESTILO);
  try {
    if (cores) localStorage.setItem(CHAVE_COR, JSON.stringify(cores));
    else localStorage.removeItem(CHAVE_COR);
  } catch {
    // sem armazenamento: vale só nesta sessão
  }
  if (!cores) {
    estilo?.remove();
    return;
  }
  if (!estilo) {
    estilo = document.createElement('style');
    estilo.id = ID_ESTILO;
    document.head.append(estilo);
  }
  estilo.textContent = `:root{${variaveis(cores.claro)}}
@media (prefers-color-scheme: dark){:root:not([data-tema="claro"]){${variaveis(cores.escuro)}}}
:root[data-tema="escuro"]{${variaveis(cores.escuro)}}`;
}

/** A cor da última vez, para pintar a tela de senha antes de o banco abrir. */
export function lerCorClinicaGuardada(): CoresClinica | null {
  try {
    const v = localStorage.getItem(CHAVE_COR);
    const c = v ? (JSON.parse(v) as CoresClinica) : null;
    return c?.claro?.primaria && c.escuro?.primaria ? c : null;
  } catch {
    return null;
  }
}
