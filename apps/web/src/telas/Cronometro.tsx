// O tempo da sessão no registro (pedido do Bruno, 29/10): quanto já passou, contra a duração da
// sessão (50 minutos quando não há outra). Começa no toque em "Iniciar" e sobrevive ao F5; para ao
// registrar a sessão ou no "Zerar". Só um corre por vez: iniciar o de outro atendimento para o que
// estava correndo (pedido do Bruno, 29/10).
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

export const MINUTOS_PADRAO = 50;
const chaveDe = (paciente: string) => `psixia.cronometro.${paciente}`;
/** O paciente cujo tempo está correndo. */
const CHAVE_ATIVO = 'psixia.cronometro.ativo';
/** Avisa as outras telas abertas nesta aba (o `storage` só chega às outras abas). */
const MUDOU = 'psixia-cronometro';

type Estado = { inicio: number; pausadoEm?: number };

function ler(paciente: string): Estado | null {
  try {
    const e = JSON.parse(localStorage.getItem(chaveDe(paciente)) ?? 'null') as Estado | null;
    // Esquecido aberto de um dia para o outro: começa de novo.
    return e && Date.now() - e.inicio < 12 * 3_600_000 ? e : null;
  } catch {
    return null;
  }
}

function gravar(paciente: string, e: Estado | null) {
  try {
    if (e) localStorage.setItem(chaveDe(paciente), JSON.stringify(e));
    else localStorage.removeItem(chaveDe(paciente));
    if (e && e.pausadoEm === undefined) {
      // Este passa a correr: o de outro atendimento para onde está.
      const outro = localStorage.getItem(CHAVE_ATIVO);
      const dele = outro && outro !== paciente ? ler(outro) : null;
      if (outro && dele && dele.pausadoEm === undefined)
        localStorage.setItem(chaveDe(outro), JSON.stringify({ ...dele, pausadoEm: Date.now() }));
      localStorage.setItem(CHAVE_ATIVO, paciente);
    } else if (localStorage.getItem(CHAVE_ATIVO) === paciente) localStorage.removeItem(CHAVE_ATIVO);
  } catch {
    // Sem armazenamento: o tempo vale só enquanto a página estiver aberta.
  }
  window.dispatchEvent(new Event(MUDOU));
}

export type Cronometro = ReturnType<typeof useCronometro>;

/** O cronômetro da sessão de um paciente. */
export function useCronometro(paciente: string) {
  const [estado, setEstado] = useState<Estado | null>(() => ler(paciente));
  const [agora, setAgora] = useState(Date.now);
  const rodando = !!estado && estado.pausadoEm === undefined;
  // Outro atendimento iniciou (nesta aba ou em outra): relê o estado deste.
  useEffect(() => {
    const reler = () => setEstado(ler(paciente));
    reler();
    window.addEventListener(MUDOU, reler);
    window.addEventListener('storage', reler);
    return () => {
      window.removeEventListener(MUDOU, reler);
      window.removeEventListener('storage', reler);
    };
  }, [paciente]);
  useEffect(() => {
    if (!rodando) return;
    const i = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(i);
  }, [rodando]);
  const mudar = useCallback(
    (e: Estado | null) => {
      gravar(paciente, e);
      setEstado(e);
      setAgora(Date.now());
    },
    [paciente],
  );
  const decorrido = estado ? (estado.pausadoEm ?? agora) - estado.inicio : 0;
  return {
    iniciado: !!estado,
    rodando,
    decorrido,
    iniciar: () => mudar({ inicio: Date.now() }),
    pausar: () => estado && mudar({ ...estado, pausadoEm: Date.now() }),
    continuar: () =>
      estado?.pausadoEm !== undefined &&
      mudar({ inicio: estado.inicio + (Date.now() - estado.pausadoEm) }),
    zerar: () => mudar(null),
  };
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');
function relogio(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h
    ? `${h}:${doisDigitos(m)}:${doisDigitos(s % 60)}`
    : `${doisDigitos(m)}:${doisDigitos(s % 60)}`;
}

/**
 * O tempo à vista: corre contra os minutos da sessão, avisa nos últimos 5 e mostra quanto passou
 * depois. `compacto` para a janelinha das anotações.
 */
export function TempoDaSessao({
  cronometro: c,
  minutos,
  compacto = false,
}: {
  cronometro: Cronometro;
  minutos: number;
  compacto?: boolean;
}) {
  const total = (minutos > 0 ? minutos : MINUTOS_PADRAO) * 60_000;
  const falta = total - c.decorrido;
  const tom = falta <= 0 ? 'text-perigo' : falta <= 5 * 60_000 ? 'text-aviso' : 'text-texto';
  const barra = falta <= 0 ? 'bg-perigo' : falta <= 5 * 60_000 ? 'bg-aviso' : 'bg-primaria';
  const botao = `grid shrink-0 place-items-center rounded-ui text-texto-suave hover:bg-superficie ${compacto ? 'size-7' : 'size-8'}`;
  const icone = compacto ? 14 : 16;

  if (!c.iniciado)
    return (
      <button
        type="button"
        onClick={c.iniciar}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-ui border border-borda px-2.5 font-medium text-texto hover:bg-superficie ${compacto ? 'h-7 text-xs' : 'h-9 text-sm'}`}
        title={`Conta o tempo da sessão (${total / 60_000} minutos)`}
      >
        <Play size={icone} aria-hidden />
        Iniciar {compacto ? '' : `${total / 60_000} min`}
      </button>
    );

  return (
    <div
      className={`flex shrink-0 items-center gap-1 ${compacto ? '' : 'rounded-ui border border-borda px-1.5'}`}
    >
      <div className="flex flex-col items-end">
        <span
          role="timer"
          aria-label="Tempo da sessão"
          className={`font-semibold tabular-nums ${tom} ${compacto ? 'text-xs' : 'text-sm'}`}
        >
          {relogio(c.decorrido)}
          {!compacto && (
            <span className="font-normal text-texto-suave"> / {total / 60_000} min</span>
          )}
        </span>
        {!compacto && (
          <span className="h-1 w-24 overflow-hidden rounded-full bg-superficie" aria-hidden>
            <span
              className={`block h-full ${barra}`}
              style={{ width: `${Math.min(100, (c.decorrido / total) * 100)}%` }}
            />
          </span>
        )}
      </div>
      {!compacto && falta <= 0 && (
        <span className="text-xs text-perigo">+{Math.floor(-falta / 60_000)} min</span>
      )}
      {c.rodando ? (
        <button type="button" onClick={c.pausar} aria-label="Pausar o tempo" className={botao}>
          <Pause size={icone} aria-hidden />
        </button>
      ) : (
        <button
          type="button"
          onClick={c.continuar}
          aria-label="Continuar o tempo"
          className={botao}
        >
          <Play size={icone} aria-hidden />
        </button>
      )}
      {!compacto && (
        <button type="button" onClick={c.zerar} aria-label="Zerar o tempo" className={botao}>
          <RotateCcw size={icone} aria-hidden />
        </button>
      )}
    </div>
  );
}
