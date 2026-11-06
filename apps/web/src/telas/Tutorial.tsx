// Tutorial da primeira vez: uma janela com 5 passos curtos que apresenta as áreas do app pelos
// nomes do menu. Aparece uma vez só neste navegador; fechar, pular ou terminar marca como visto e
// ele não volta (relatório de usabilidade com leigos, 05/11; pedido do Bruno em 06/11).
import { Botao, estiloBotao } from '@psixia/ui';
import { CalendarDays, type LucideIcon, Megaphone, Sparkles, Users, Wallet, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export const CHAVE_TUTORIAL = 'psixia.tutorial';
/** Nos testes o tutorial só aparece quando o teste pede (senão cobriria todas as telas). */
export const CHAVE_TUTORIAL_TESTE = 'psixia.tutorial.teste';

interface Passo {
  icone: LucideIcon;
  titulo: string;
  texto: string;
}

const PASSOS: Passo[] = [
  {
    icone: Sparkles,
    titulo: 'Boas-vindas ao Psixia',
    texto:
      'Aqui ficam seus pacientes, a agenda, as sessões e o financeiro do consultório. Seus dados ficam guardados com segurança numa pasta só sua. Em 1 minuto mostramos onde fica cada coisa.',
  },
  {
    icone: Users,
    titulo: 'Pacientes',
    texto:
      'Comece por aqui: clique em Novo para cadastrar um paciente. Ao abrir um paciente você vê a ficha completa, as sessões, os pagamentos e os documentos dele.',
  },
  {
    icone: CalendarDays,
    titulo: 'Agenda',
    texto:
      'Marque as consultas no + de um horário. No dia, marque se o paciente veio ou faltou com um clique.',
  },
  {
    icone: Wallet,
    titulo: 'Financeiro e Início',
    texto:
      'No Financeiro você vê o que recebeu e quem está devendo. O Início mostra um resumo do consultório: sessões de hoje, valores e aniversários.',
  },
  {
    icone: Megaphone,
    titulo: 'Campanhas e Configurações',
    texto:
      'Em Campanhas você prepara mensagens de WhatsApp, como lembretes de sessão; nada é enviado sem você confirmar. Em Configurações ficam seus dados profissionais, o logotipo, a cópia de segurança e a ajuda.',
  },
];

function lerVisto(): boolean {
  try {
    if (localStorage.getItem(CHAVE_TUTORIAL)) return true;
    if (__TESTE__ && !localStorage.getItem(CHAVE_TUTORIAL_TESTE)) return true;
    return false;
  } catch {
    // Sem armazenamento (janela anônima restrita): não incomodar a cada abertura.
    return true;
  }
}

function marcarVisto() {
  try {
    localStorage.setItem(CHAVE_TUTORIAL, 'visto');
  } catch {
    // Sem armazenamento: nada a guardar.
  }
}

export function Tutorial() {
  const [aberto, setAberto] = useState(() => !lerVisto());
  const [passo, setPasso] = useState(0);
  const dialogo = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (aberto) dialogo.current?.showModal();
  }, [aberto]);

  if (!aberto) return null;

  const fechar = () => dialogo.current?.close();
  const atual = PASSOS[passo] ?? PASSOS[0];
  if (!atual) return null;
  const Icone = atual.icone;
  const ultimo = passo === PASSOS.length - 1;

  return (
    <dialog
      ref={dialogo}
      aria-label="Conheça o Psixia"
      onClose={() => {
        marcarVisto();
        setAberto(false);
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-borda bg-superficie-elevada p-0 text-texto shadow-ui backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-info-fundo text-primaria">
            <Icone size={22} aria-hidden />
          </span>
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar o tutorial"
            className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
          >
            <X size={16} aria-hidden />
          </button>
        </div>
        <div className="flex flex-col gap-2" aria-live="polite">
          <p className="m-0 text-xs font-semibold tracking-wide text-texto-suave uppercase">
            Passo {passo + 1} de {PASSOS.length}
          </p>
          <h2 className="m-0 text-lg font-bold tracking-tight">{atual.titulo}</h2>
          <p className="m-0 text-[15px] leading-relaxed">{atual.texto}</p>
        </div>
        <div className="flex justify-center gap-1.5" aria-hidden>
          {PASSOS.map((p, i) => (
            <span
              key={p.titulo}
              className={`h-1.5 rounded-full transition-all ${
                i === passo ? 'w-5 bg-primaria' : 'w-1.5 bg-borda'
              }`}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {passo === 0 ? (
            <Botao variante="fantasma" onClick={fechar}>
              Pular
            </Botao>
          ) : (
            <Botao variante="secundaria" onClick={() => setPasso(passo - 1)}>
              Voltar
            </Botao>
          )}
          <Botao variante="primaria" onClick={() => (ultimo ? fechar() : setPasso(passo + 1))}>
            {ultimo ? 'Começar a usar' : 'Próximo'}
          </Botao>
        </div>
      </div>
    </dialog>
  );
}
