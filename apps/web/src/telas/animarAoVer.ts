// Os gráficos se desenham quando aparecem na tela, não quando a página abre (pedido do Bruno,
// 31/10). No celular quase todos ficam abaixo da dobra: animados ao abrir, a animação já tinha
// acabado quando a pessoa rolava até eles. Enquanto o gráfico não aparece, as animações dele
// ficam pausadas no primeiro quadro (estilo.css, [data-anim="espera"]).
import { useCallback } from 'react';

/** Ref de função para o elemento de fora do gráfico; junta com outro ref se precisar. */
export function useAnimarAoVer<T extends Element>(outro?: (el: T | null) => void) {
  return useCallback(
    (el: T | null) => {
      outro?.(el);
      const sair = () => outro?.(null);
      if (!el || !(el instanceof HTMLElement || el instanceof SVGElement)) return sair;
      if (typeof IntersectionObserver === 'undefined') return sair;
      // Já está na tela no primeiro quadro: anima na hora, sem esperar o observador.
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.9 && r.bottom > 0) return sair;
      el.dataset.anim = 'espera';
      const io = new IntersectionObserver(
        (entradas) => {
          if (entradas.some((e) => e.isIntersecting)) {
            el.dataset.anim = 'ver';
            io.disconnect();
          }
        },
        { threshold: 0.3 },
      );
      io.observe(el);
      // React 19: a volta do ref roda quando o elemento sai (no lugar de chamar com null).
      return () => {
        io.disconnect();
        sair();
      };
    },
    [outro],
  );
}
