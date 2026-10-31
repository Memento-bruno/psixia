// Botão "Inserir variável": mostra as variáveis que a mensagem entende e põe a escolhida onde está
// o cursor do campo, para a psicóloga não precisar decorar {nome}, {data} etc.
import { Braces } from 'lucide-react';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { VARIAVEIS } from '../app/campanhas';

export function BotaoVariaveis({
  campo,
  valor,
  aoMudar,
  lembrete,
}: {
  campo: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  valor: string;
  aoMudar: (novo: string) => void;
  /** No lembrete da sessão de amanhã também valem {data}, {horario} e {link}. */
  lembrete: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const lista = useId();

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(false);
    };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  function inserir(chave: string) {
    const el = campo.current;
    // Sem cursor no campo (nunca foi clicado), a variável vai para o fim do texto.
    const ini = el?.selectionStart ?? valor.length;
    const fim = el?.selectionEnd ?? ini;
    aoMudar(valor.slice(0, ini) + chave + valor.slice(fim));
    setAberto(false);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(ini + chave.length, ini + chave.length);
    });
  }

  return (
    <div ref={caixa} className="relative self-start">
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls={lista}
        onClick={() => setAberto((a) => !a)}
        className="inline-flex h-8 items-center gap-1.5 rounded-ui border border-borda bg-superficie-elevada px-2.5 text-xs font-medium text-primaria hover:bg-superficie"
      >
        <Braces size={14} aria-hidden />
        Inserir variável
      </button>
      {aberto && (
        <div
          id={lista}
          role="menu"
          aria-label="Variáveis"
          className="absolute left-0 z-20 mt-1 flex w-72 max-w-[calc(100vw-2rem)] flex-col rounded-ui border border-borda bg-superficie-elevada p-1 shadow-lg"
        >
          {VARIAVEIS.map((v) => {
            const desligada = !!v.soLembrete && !lembrete;
            return (
              <button
                key={v.chave}
                type="button"
                role="menuitem"
                disabled={desligada}
                onClick={() => inserir(v.chave)}
                className="flex flex-col items-start gap-0.5 rounded-ui px-2.5 py-2 text-left hover:bg-superficie disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
              >
                <span className="font-mono text-sm text-primaria">{v.chave}</span>
                <span className="text-xs text-texto-suave">
                  {v.rotulo}
                  {desligada && ' (só no lembrete da sessão de amanhã)'}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
