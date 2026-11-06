// Explicações num ícone (pedido do Bruno, 31/10): os textos de "como funciona" saíram do meio das
// telas e foram para um ⓘ. No computador o texto aparece ao passar o mouse (ou ao chegar pelo Tab);
// no celular, ao tocar no ícone, e some ao tocar fora. Assim sobra espaço para o que importa.
//
// A caixa vai para o <body> (portal): dentro dos cartões com container query um `position: fixed`
// ficaria preso ao cartão. O texto também fica sempre no ícone para o leitor de tela
// (aria-describedby), aberto ou não.
import { Info as IconeInfo } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const LARGURA = 288;
const MARGEM = 8;

type Posicao = { left: number; width: number } & ({ top: number } | { bottom: number });

export function Info({
  children,
  rotulo = 'Mais informações',
  tamanho = 15,
  className = '',
  idTexto,
}: {
  children: ReactNode;
  /** Nome do botão para o leitor de tela (ex.: "Sobre a previsão"). */
  rotulo?: string;
  tamanho?: number;
  className?: string;
  /** Id do texto escondido, para um campo apontar para ele (aria-describedby). */
  idTexto?: string | undefined;
}) {
  const gerado = useId();
  const id = idTexto ?? `${gerado}-texto`;
  const botao = useRef<HTMLButtonElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Posicao | null>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ultimoPonteiro = useRef<string>('');

  const abrir = useCallback(() => {
    clearTimeout(espera.current);
    const b = botao.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const width = Math.min(LARGURA, vw - 2 * MARGEM);
    const left = Math.max(MARGEM, Math.min(r.left + r.width / 2 - width / 2, vw - width - MARGEM));
    // Embaixo do ícone; perto do fim da tela, em cima.
    const emCima = window.innerHeight - r.bottom < 180 && r.top > 180;
    setPos(
      emCima
        ? { left, width, bottom: window.innerHeight - r.top + 6 }
        : { left, width, top: r.bottom + 6 },
    );
  }, []);
  const fechar = useCallback(() => {
    clearTimeout(espera.current);
    setPos(null);
  }, []);
  const fecharLogo = () => {
    clearTimeout(espera.current);
    espera.current = setTimeout(() => setPos(null), 150);
  };

  const aberto = pos !== null;
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (botao.current?.contains(alvo) || caixa.current?.contains(alvo)) return;
      fechar();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar();
    };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', tecla);
    window.addEventListener('scroll', fechar, true);
    window.addEventListener('resize', fechar);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('scroll', fechar, true);
      window.removeEventListener('resize', fechar);
    };
  }, [aberto, fechar]);
  useEffect(() => () => clearTimeout(espera.current), []);

  const mouse = (e: React.PointerEvent) => e.pointerType === 'mouse';

  return (
    <>
      <button
        ref={botao}
        type="button"
        aria-label={rotulo}
        aria-describedby={id}
        aria-expanded={aberto}
        onPointerDown={(e) => {
          ultimoPonteiro.current = e.pointerType;
        }}
        onPointerEnter={(e) => mouse(e) && abrir()}
        onPointerLeave={(e) => mouse(e) && fecharLogo()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          // Com o mouse, a caixa já abriu ao passar por cima: o clique só a mantém.
          if (ultimoPonteiro.current === 'mouse') abrir();
          else if (aberto) fechar();
          else abrir();
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) abrir();
        }}
        onBlur={fecharLogo}
        className={`relative inline-flex size-5 shrink-0 items-center justify-center rounded-full align-middle text-texto-fraco alvo-toque before:absolute before:-inset-3 before:content-[''] hover:text-primaria focus-visible:text-primaria aria-expanded:text-primaria ${className}`}
      >
        <IconeInfo size={tamanho} strokeWidth={2.2} aria-hidden />
        <span id={id} className="sr-only">
          {children}
        </span>
      </button>
      {pos &&
        createPortal(
          <div
            ref={caixa}
            role="tooltip"
            onPointerEnter={(e) => mouse(e) && clearTimeout(espera.current)}
            onPointerLeave={(e) => mouse(e) && fecharLogo()}
            className="fixed z-[70] rounded-xl border border-borda bg-superficie-elevada px-3 py-2.5 text-left text-xs leading-relaxed font-normal tracking-normal text-texto normal-case shadow-lg"
            style={pos}
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}

/** Título com o ⓘ ao lado, alinhados. */
export function ComInfo({
  children,
  info,
  rotulo,
  className = '',
}: {
  children: ReactNode;
  info: ReactNode;
  rotulo?: string;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      {children}
      <Info {...(rotulo ? { rotulo } : {})}>{info}</Info>
    </span>
  );
}
