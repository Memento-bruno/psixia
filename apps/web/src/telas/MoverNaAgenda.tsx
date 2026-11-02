// Arrastar sessões e compromissos na Agenda (pedido do Bruno, 02/11). No computador, segura e
// arrasta com o mouse; no toque (celular e tablet), segura o dedo um instante parado e então
// arrasta. Ao soltar, a sessão muda de dia e hora na hora (com "Desfazer" no aviso); o compromisso
// do Google ou do Outlook muda lá na conta. Só se arrasta o que ainda vai acontecer: a sessão com a
// presença a marcar e o compromisso de uma agenda que a psicóloga pode editar.
import { CampoTexto, estiloBotao } from '@psixia/ui';
import { X } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { type Compromisso, DURACAO_PADRAO, minutos, sessoesNoHorario } from '../app/agenda';
import { moverCompromisso, SemPermissaoDeEditar } from '../app/agendaExterna';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { CompromissoExterno } from '../nuvem/calendario';
import { entrarNaNuvem } from '../nuvem/conta';

export type Arrastavel =
  | { tipo: 'sessao'; c: Compromisso }
  | { tipo: 'externo'; e: CompromissoExterno };

export const idDe = (a: Arrastavel) => (a.tipo === 'sessao' ? a.c.id : a.e.id);

export const horaDeMinutos = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Onde está agora: o dia, o começo e a duração em minutos. */
export function ondeEsta(a: Arrastavel): { data: string; inicio: number; duracao: number } {
  if (a.tipo === 'sessao')
    return {
      data: a.c.data as string,
      inicio: minutos(a.c.hora_inicio ?? '00:00'),
      duracao: a.c.duracao_min ?? DURACAO_PADRAO,
    };
  const inicio = minutos(a.e.inicio.slice(11, 16));
  const diasDepois = a.e.fim.slice(0, 10) > a.e.inicio.slice(0, 10) ? 24 * 60 : 0;
  return {
    data: a.e.inicio.slice(0, 10),
    inicio,
    duracao: diasDepois + minutos(a.e.fim.slice(11, 16)) - inicio,
  };
}

/**
 * Pode arrastar: a sessão agendada (presença a marcar, com dia e hora) e o compromisso com hora,
 * de um dia só, numa agenda que deixa mudar.
 */
export function podeArrastar(a: Arrastavel): boolean {
  if (a.tipo === 'sessao') return a.c.presenca === null && !!a.c.data && !!a.c.hora_inicio;
  if (!a.e.podeCancelar || a.e.diaInteiro) return false;
  const { duracao } = ondeEsta(a);
  return duracao > 0 && minutos(a.e.inicio.slice(11, 16)) + duracao <= 24 * 60;
}

// ─── O gesto ───────────────────────────────────────────────────────────────────────────────────

export type Ponto = { x: number; y: number };
export type Arrasto = {
  item: Arrastavel;
  ponto: Ponto;
  /** Onde o dedo ou o mouse pegou, a partir do topo do bloco (px). */
  pegouEm: number;
};

const SEGURAR_MS = 350;
const MEXEU_PX = 6;
const BORDA_ROLAR = 56;

/**
 * O gesto de arrastar com o mouse ou com o dedo. `iniciar` vai no `onPointerDown` do bloco. O
 * clique que vem depois de soltar é engolido (o bloco não abre a sessão nem os detalhes).
 */
export function useArrastar(aoSoltar: (a: Arrasto) => void) {
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const soltar = useRef(aoSoltar);
  soltar.current = aoSoltar;
  const limpar = useRef<(() => void) | null>(null);
  useEffect(() => () => limpar.current?.(), []);

  function iniciar(ev: React.PointerEvent<HTMLElement>, item: Arrastavel) {
    if (ev.button !== 0 || !podeArrastar(item)) return;
    limpar.current?.();
    const inicio = { x: ev.clientX, y: ev.clientY };
    const bloco = ev.currentTarget;
    const pegouEm = ev.clientY - bloco.getBoundingClientRect().top;
    const toque = ev.pointerType !== 'mouse';
    let ativo: Arrasto | null = null;
    let ultimo = inicio;
    let rolar = 0;
    let timer = 0;

    const comecar = () => {
      ativo = { item, ponto: ultimo, pegouEm };
      setArrasto(ativo);
      document.body.style.userSelect = 'none';
      if (toque) navigator.vibrate?.(15);
    };
    // Perto da borda de cima ou de baixo, a página rola sozinha.
    const passo = () => {
      if (!ativo) return;
      const v = ultimo.y < BORDA_ROLAR ? -10 : ultimo.y > window.innerHeight - BORDA_ROLAR ? 10 : 0;
      if (v) {
        window.scrollBy(0, v);
        ativo = { ...ativo, ponto: { ...ultimo } };
        setArrasto(ativo);
      }
      rolar = requestAnimationFrame(passo);
    };
    const mover = (e: PointerEvent) => {
      if (e.pointerId !== ev.pointerId) return;
      ultimo = { x: e.clientX, y: e.clientY };
      const longe = Math.hypot(ultimo.x - inicio.x, ultimo.y - inicio.y) > MEXEU_PX;
      if (!ativo) {
        // No toque, mexer antes do tempo é rolar a tela: desiste do arrasto.
        if (toque && longe) return fim();
        if (!toque && longe) {
          comecar();
          rolar = requestAnimationFrame(passo);
        }
        return;
      }
      ativo = { ...ativo, ponto: ultimo };
      setArrasto(ativo);
    };
    // Com o arrasto valendo, o dedo não rola a tela.
    const segurarTela = (e: TouchEvent) => {
      if (ativo) e.preventDefault();
    };
    // Só o clique que o próprio bloco recebe ao soltar (não abre a sessão); um clique em outro
    // lugar logo depois (o "Mover" do diálogo no celular) passa normalmente.
    const engolirClique = (e: MouseEvent) => {
      if (!(e.target instanceof Node) || !bloco.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      window.removeEventListener('click', engolirClique, { capture: true });
    };
    const semMenu = (e: Event) => {
      if (ativo || toque) e.preventDefault();
    };
    const acabar = (e: PointerEvent) => {
      if (e.pointerId !== ev.pointerId) return;
      const final = ativo;
      fim();
      if (!final) return;
      window.addEventListener('click', engolirClique, { capture: true });
      setTimeout(() => window.removeEventListener('click', engolirClique, { capture: true }), 300);
      soltar.current({ ...final, ponto: { x: e.clientX, y: e.clientY } });
    };
    const cancelar = (e: PointerEvent) => {
      if (e.pointerId === ev.pointerId) fim();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fim();
    };
    function fim() {
      clearTimeout(timer);
      cancelAnimationFrame(rolar);
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', acabar);
      window.removeEventListener('pointercancel', cancelar);
      window.removeEventListener('touchmove', segurarTela);
      window.removeEventListener('contextmenu', semMenu, { capture: true });
      window.removeEventListener('keydown', tecla);
      document.body.style.userSelect = '';
      ativo = null;
      limpar.current = null;
      setArrasto(null);
    }
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', acabar);
    window.addEventListener('pointercancel', cancelar);
    window.addEventListener('touchmove', segurarTela, { passive: false });
    window.addEventListener('contextmenu', semMenu, { capture: true });
    window.addEventListener('keydown', tecla);
    limpar.current = fim;
    if (toque)
      timer = window.setTimeout(() => {
        comecar();
        rolar = requestAnimationFrame(passo);
      }, SEGURAR_MS);
  }

  return { arrasto, iniciar };
}

/** No bloco que dá para arrastar: sem seleção de texto nem o menu do toque longo no link. */
export const ESTILO_ARRASTAVEL: React.CSSProperties = {
  WebkitTouchCallout: 'none',
  WebkitUserSelect: 'none',
  userSelect: 'none',
};

// ─── Mudar de horário ──────────────────────────────────────────────────────────────────────────

const DIA_CURTO = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const diaCurto = (d: string) =>
  DIA_CURTO.format(
    new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))),
  ).replace(/\./g, '');

export type Aviso = {
  texto: string;
  erro?: boolean;
  desfazer?: () => void;
  /** O Google ainda não deu a permissão de editar eventos: entra de novo e tenta outra vez. */
  permissao?: () => void;
};

/** Muda o horário e devolve o aviso para a Agenda mostrar. */
export function useMover() {
  const { pacientes, recarregar } = useSessao();
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [movendo, setMovendo] = useState(false);

  useEffect(() => {
    if (!aviso || aviso.erro || aviso.permissao || movendo) return;
    const t = setTimeout(() => setAviso(null), 8000);
    return () => clearTimeout(t);
  }, [aviso, movendo]);

  async function mover(a: Arrastavel, data: string, inicio: number, desfazendo = false) {
    const antes = ondeEsta(a);
    if (antes.data === data && antes.inicio === inicio) return;
    const hora = horaDeMinutos(inicio);
    const quando = `${diaCurto(data)} às ${hora}`;
    setMovendo(true);
    try {
      if (a.tipo === 'sessao') {
        const travadas = sessoesNoHorario(pacientes, data, hora, antes.duracao, a.c.id);
        if (travadas.length) {
          setAviso({
            erro: true,
            texto: `Esse horário já está reservado (${travadas
              .map((c) => `${c.paciente.nome} às ${c.hora_inicio}`)
              .join(', ')}). A sessão ficou onde estava.`,
          });
          return;
        }
        await pedir('moverSessao', { id: a.c.id, data, hora });
        await recarregar();
        setAviso({
          texto: desfazendo
            ? `A sessão de ${a.c.paciente.nome} voltou para ${quando}.`
            : `Sessão de ${a.c.paciente.nome} movida para ${quando}.`,
          ...(desfazendo
            ? {}
            : {
                desfazer: () =>
                  void mover(
                    { ...a, c: { ...a.c, data, hora_inicio: hora } },
                    antes.data,
                    antes.inicio,
                    true,
                  ),
              }),
        });
        return;
      }
      setAviso({ texto: `Mudando “${a.e.titulo}” no ${a.e.conta}…` });
      const ini = `${data}T${hora}`;
      const fim = `${data}T${horaDeMinutos(Math.min(24 * 60 - 1, inicio + antes.duracao))}`;
      await moverCompromisso(a.e, ini, fim);
      const movido: Arrastavel = { tipo: 'externo', e: { ...a.e, inicio: ini, fim } };
      setAviso({
        texto: desfazendo
          ? `“${a.e.titulo}” voltou para ${quando}.`
          : `“${a.e.titulo}” movido para ${quando} no ${a.e.conta}. Quem foi convidado recebe o aviso.`,
        ...(desfazendo
          ? {}
          : { desfazer: () => void mover(movido, antes.data, antes.inicio, true) }),
      });
    } catch (x) {
      if (x instanceof SemPermissaoDeEditar)
        setAviso({
          erro: true,
          texto: x.message,
          permissao: () => {
            // Ainda dentro do toque (o Safari do iPhone bloqueia a janela depois de uma espera).
            entrarNaNuvem('google', false, 'agenda').then(
              () => void mover(a, data, inicio, desfazendo),
              (e: Error) =>
                setAviso({
                  erro: true,
                  texto:
                    e.message === 'janela_bloqueada'
                      ? 'O navegador não deixou abrir a janela do Google. Libere as janelas do Psixia e tente de novo.'
                      : e.message,
                }),
            );
          },
        });
      else setAviso({ erro: true, texto: (x as Error).message });
    } finally {
      setMovendo(false);
    }
  }

  return { mover, aviso, fecharAviso: () => setAviso(null), movendo };
}

/** O aviso embaixo da tela: o que mudou, com "Desfazer"; ou o erro. */
export function AvisoMover({ aviso, aoFechar }: { aviso: Aviso | null; aoFechar: () => void }) {
  if (!aviso) return null;
  return (
    <div
      role={aviso.erro ? 'alert' : 'status'}
      className={`fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border px-4 py-3 text-sm shadow-ui lg:bottom-6 ${aviso.erro ? 'border-perigo/40 bg-perigo-fundo text-texto' : 'border-borda bg-superficie-elevada text-texto'}`}
    >
      <span className="min-w-0 flex-1">{aviso.texto}</span>
      {aviso.desfazer && (
        <button
          type="button"
          onClick={aviso.desfazer}
          className={estiloBotao({ variante: 'link', tamanho: 'pequeno' })}
        >
          Desfazer
        </button>
      )}
      {aviso.permissao && (
        <button
          type="button"
          onClick={aviso.permissao}
          className={estiloBotao({ variante: 'primaria', tamanho: 'pequeno' })}
        >
          Dar a permissão no Google
        </button>
      )}
      <button
        type="button"
        onClick={aoFechar}
        aria-label="Fechar o aviso"
        className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
      >
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}

/**
 * No celular a semana é uma lista de dias: soltar num dia pergunta a hora (já vem a de agora).
 */
export function MoverParaDia({
  item,
  data,
  aoMover,
  aoFechar,
}: {
  item: Arrastavel;
  data: string;
  aoMover: (data: string, inicio: number) => void;
  aoFechar: () => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [dia, setDia] = useState(data);
  const [hora, setHora] = useState(horaDeMinutos(ondeEsta(item).inicio));
  const [erro, setErro] = useState<string>();
  useEffect(() => {
    dialogo.current?.showModal();
  }, []);
  const nome =
    item.tipo === 'sessao' ? `a sessão de ${item.c.paciente.nome}` : `“${item.e.titulo}”`;

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return setErro('Escolha o dia.');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return setErro('Escolha a hora.');
    dialogo.current?.close();
    aoMover(dia, minutos(hora));
  }

  return (
    <dialog
      ref={dialogo}
      onClose={aoFechar}
      aria-label="Mudar de horário"
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-borda bg-superficie-elevada p-0 text-texto shadow-ui backdrop:bg-black/40"
    >
      <form onSubmit={enviar} noValidate className="flex flex-col gap-3 p-4">
        <div>
          <h2 className="m-0 text-base font-semibold">Mudar de horário</h2>
          <p className="m-0 text-sm text-texto-suave">Para quando vai {nome}?</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <CampoTexto
            rotulo="Dia"
            type="date"
            value={dia}
            onChange={(e) => setDia(e.target.value)}
          />
          <CampoTexto
            rotulo="Hora"
            type="time"
            value={hora}
            onChange={(e) => setHora(e.target.value)}
            erro={erro}
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => dialogo.current?.close()}
            className={estiloBotao({})}
          >
            Deixar como está
          </button>
          <button type="submit" className={estiloBotao({ variante: 'primaria' })}>
            Mover
          </button>
        </div>
      </form>
    </dialog>
  );
}
