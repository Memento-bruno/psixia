// "Destacar" o registro da sessão (redesign da ficha, 2026-10-24; em todo lugar desde 29/10, pedido
// do Bruno). No Chrome do computador, uma janelinha que fica por cima da chamada de vídeo
// (Document Picture-in-Picture). Em outro navegador de computador, uma janela pequena que se põe
// ao lado da chamada. No celular (onde nenhum site fica por cima de outro app), as anotações
// ocupam a tela inteira, enxutas, para usar em tela dividida com o app da chamada.
import type { Presenca } from '@psixia/core';
import { Botao, estiloBotao } from '@psixia/ui';
import { ArrowLeft, PictureInPicture2 } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NOME_PRESENCA } from './comum';

type JanelaPiP = { requestWindow(o: { width: number; height: number }): Promise<Window> };
const pip = () => (globalThis as { documentPictureInPicture?: JanelaPiP }).documentPictureInPicture;

const OPCOES_PRESENCA = (['presente', 'falta', 'falta_justificada'] as const).map((p) => ({
  valor: p,
  rotulo: p === 'falta_justificada' ? 'Justificada' : NOME_PRESENCA[p],
}));

/** Computador (mouse e tela larga): dá para abrir uma janela ao lado da chamada. */
const computador = () =>
  window.matchMedia('(pointer: fine)').matches && window.matchMedia('(min-width: 768px)').matches;

/**
 * Dá à janela os estilos e o tema do app, para ela ter a mesma cara. Copia o texto das regras, já
 * carregado nesta aba, em vez de pedir o arquivo .css de novo: depois de uma publicação nova o
 * arquivo antigo some do servidor e a janela abria sem visual nenhum (Bruno, 02/11).
 */
function vestir(janela: Window) {
  const doc = janela.document;
  for (const folha of Array.from(document.styleSheets)) {
    let regras: string | null = null;
    try {
      regras = Array.from(folha.cssRules, (r) => r.cssText).join('\n');
    } catch {
      // Folha de outro endereço (não há no app): cai para o link.
    }
    if (regras !== null) {
      const estilo = doc.createElement('style');
      estilo.textContent = regras;
      doc.head.append(estilo);
    } else if (folha.ownerNode instanceof HTMLLinkElement) {
      const link = doc.createElement('link');
      link.rel = 'stylesheet';
      link.href = folha.ownerNode.href;
      doc.head.append(link);
    }
  }
  for (const a of document.documentElement.attributes)
    doc.documentElement.setAttribute(a.name, a.value);
  doc.title = 'Psixia: anotações';
  doc.body.className = 'm-0 bg-superficie-elevada text-texto';
}

/** Abre a janela das anotações no computador (dentro do toque). `null`: o navegador não deixou. */
async function abrirJanela(): Promise<Window | null> {
  const api = pip();
  let janela: Window | null = null;
  if (api) {
    janela = await api.requestWindow({ width: 360, height: 280 }).catch(() => null);
  } else {
    janela = window.open('', 'psixia-anotacoes', 'popup,width=400,height=340');
    // Uma janela que já estava aberta, de outra sessão: começa limpa.
    if (janela) janela.document.body.replaceChildren();
  }
  if (janela) vestir(janela);
  return janela;
}

export type Destaque = null | { tipo: 'janela'; janela: Window } | { tipo: 'tela' };

/** Abre e fecha o destaque; fecha sozinho ao sair da tela. */
export function useDestaque() {
  const [destaque, setDestaque] = useState<Destaque>(null);
  const janela = destaque?.tipo === 'janela' ? destaque.janela : null;
  useEffect(() => {
    if (!janela) return;
    const fechou = () => setDestaque(null);
    janela.addEventListener('pagehide', fechou);
    return () => {
      janela.removeEventListener('pagehide', fechou);
      janela.close();
    };
  }, [janela]);
  const abrir = useCallback(async () => {
    const j = computador() ? await abrirJanela() : null;
    setDestaque(j ? { tipo: 'janela', janela: j } : { tipo: 'tela' });
  }, []);
  const fechar = useCallback(() => setDestaque(null), []);
  return { destaque, abrir, fechar };
}

/** O botão, sempre à vista no alto do registro. */
export function BotaoDestacar({ aoTocar }: { aoTocar: () => void }) {
  return (
    <Botao
      type="button"
      variante="primaria"
      tamanho="medio"
      onClick={aoTocar}
      title="Só as anotações, para escrever durante a chamada de vídeo"
    >
      <PictureInPicture2 size={16} aria-hidden />
      Destacar
    </Botao>
  );
}

/** O aviso no registro enquanto as anotações estão destacadas numa janela. */
export function AvisoDestaque({ destaque }: { destaque: Destaque }) {
  if (destaque?.tipo !== 'janela') return null;
  return (
    <p className="m-0 rounded-ui bg-info-fundo px-3 py-2 text-xs text-primaria" role="status">
      As anotações estão também na janelinha da chamada. O que escrever lá aparece aqui.
    </p>
  );
}

/**
 * As anotações destacadas: só o nome, a presença, registrar e o texto. Na janela (computador) ou na
 * tela inteira (celular).
 */
export function AnotacoesDestacadas({
  destaque,
  nome,
  presenca,
  aoMudarPresenca,
  texto,
  aoMudarTexto,
  gravando,
  rotuloRegistrar = 'Registrar',
  aoRegistrar,
  aoFechar,
  tempo,
  transcricao,
}: {
  destaque: Destaque;
  nome: string;
  presenca: Presenca | null;
  aoMudarPresenca: (p: Presenca) => void;
  texto: string;
  aoMudarTexto: (t: string) => void;
  gravando: boolean;
  rotuloRegistrar?: string;
  aoRegistrar: () => void;
  aoFechar: () => void;
  /** O tempo da sessão, compacto (Cronometro.tsx). */
  tempo?: ReactNode;
  /** Ligar e parar a transcrição (Transcricao.tsx). */
  transcricao?: ReactNode;
}) {
  // Tela inteira no celular: Voltar (ou o voltar do aparelho) fecha.
  useEffect(() => {
    if (destaque?.tipo !== 'tela') return;
    history.pushState({ psixiaDestaque: true }, '');
    const aoVoltar = () => aoFechar();
    window.addEventListener('popstate', aoVoltar);
    return () => {
      window.removeEventListener('popstate', aoVoltar);
      if ((history.state as { psixiaDestaque?: boolean } | null)?.psixiaDestaque) history.back();
    };
  }, [destaque?.tipo, aoFechar]);

  if (!destaque) return null;
  const tela = destaque.tipo === 'tela';
  const conteudo = (
    <div
      className={`flex flex-col gap-2 bg-superficie-elevada font-sans ${
        tela
          ? 'fixed inset-0 z-50 h-dvh p-3 pt-[max(env(safe-area-inset-top),12px)] pb-[max(env(safe-area-inset-bottom),12px)]'
          : 'h-dvh p-2'
      }`}
      {...(tela ? { role: 'dialog', 'aria-label': 'Anotações da sessão' } : {})}
    >
      <div className="flex items-center gap-1.5">
        {tela && (
          <button
            type="button"
            onClick={aoFechar}
            aria-label="Voltar ao registro"
            className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
          >
            <ArrowLeft size={18} aria-hidden />
          </button>
        )}
        <p
          className={`m-0 min-w-0 flex-1 truncate font-semibold ${tela ? 'text-sm' : 'text-xs'}`}
          title={nome}
        >
          {nome}
        </p>
        {tempo}
        <select
          aria-label="Presença"
          value={presenca ?? ''}
          onChange={(e) => aoMudarPresenca(e.target.value as Presenca)}
          className={`shrink-0 rounded-ui border border-borda/60 bg-superficie-elevada px-1 text-texto ${tela ? 'h-9 text-sm' : 'h-7 text-xs'}`}
        >
          <option value="" disabled>
            Presença
          </option>
          {OPCOES_PRESENCA.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={gravando}
          onClick={aoRegistrar}
          className={estiloBotao({ variante: 'primaria', tamanho: tela ? 'medio' : 'pequeno' })}
        >
          {rotuloRegistrar}
        </button>
      </div>
      {transcricao}
      <textarea
        aria-label="Anotações da sessão"
        value={texto}
        onChange={(e) => aoMudarTexto(e.target.value)}
        placeholder="Anote enquanto conversa… (salvo sozinho; tudo continua no registro)"
        className={`min-h-0 flex-1 resize-none rounded-ui border border-borda/60 bg-transparent px-2.5 py-2 leading-relaxed text-texto outline-none focus:border-primaria ${tela ? 'text-base' : 'text-sm'}`}
      />
      {tela && (
        <p className="m-0 text-center text-xs text-texto-fraco">
          No Android, abra o Psixia e a chamada em tela dividida para ver os dois.
        </p>
      )}
    </div>
  );
  // A tela inteira vai direto no body: dentro de um cartão animado, `fixed` ficaria preso a ele.
  return createPortal(conteudo, tela ? document.body : destaque.janela.document.body);
}
