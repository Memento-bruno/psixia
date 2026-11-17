// Entrar no Meet rápido (grupo meet-nfse, 06/11). No Início, o cartão "Próxima sessão online" com
// o botão "Entrar no Meet" de 15 minutos antes até o fim da sessão; na ficha, o mesmo botão quando
// o paciente tem sessão online hoje. Nada de consulta nova: usa a lista que o app já tem e recalcula
// ao abrir, ao voltar para a tela e com um único timer local até o próximo limiar (app/meet.ts).
import { estiloBotao, Info } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { Video } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { naJanela, onlineDeHoje, proximaOnline, proximoLimiar, quandoTexto } from '../app/meet';
import { useSessao } from '../app/sessao';
import type { PacienteLista } from '../banco/consultas';

/** O relógio da tela: muda ao voltar para o app e quando chega o próximo limiar. */
function useAgoraComLimiares(pacientes: readonly PacienteLista[]) {
  const [agora, setAgora] = useState(() => new Date());
  const lista = useMemo(() => onlineDeHoje(pacientes, agora), [pacientes, agora]);
  useEffect(() => {
    const atualizar = () => {
      if (document.visibilityState === 'visible') setAgora(new Date());
    };
    document.addEventListener('visibilitychange', atualizar);
    window.addEventListener('focus', atualizar);
    return () => {
      document.removeEventListener('visibilitychange', atualizar);
      window.removeEventListener('focus', atualizar);
    };
  }, []);
  useEffect(() => {
    const espera = proximoLimiar(lista, agora);
    if (espera === null) return;
    // Um pouco depois do limiar, para a conta já cair do lado novo.
    const t = setTimeout(() => setAgora(new Date()), espera + 500);
    return () => clearTimeout(t);
  }, [lista, agora]);
  return { agora, lista };
}

/** "Entrar no Meet" quando o link é do Google Meet; para outra sala, "Entrar na chamada". */
const rotuloEntrar = (link: string) =>
  /^https:\/\/meet\.google\.com\//.test(link) ? 'Entrar no Meet' : 'Entrar na chamada';

/** No Início: a sessão online que está na hora (ou a próxima de hoje). */
export function CartaoProximaOnline() {
  const { pacientes } = useSessao();
  const { agora, lista } = useAgoraComLimiares(pacientes);
  const s = proximaOnline(lista, agora);
  if (!s) return null;
  const aberto = naJanela(s, agora);
  const outras = lista.length - 1;
  return (
    <section
      aria-label="Próxima sessão online"
      className={`flex flex-col gap-2 rounded-2xl border px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3 ${aberto ? 'border-primaria/40 bg-info-fundo' : 'border-borda bg-superficie-elevada'}`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-superficie text-primaria"
        >
          <Video size={18} />
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-texto-suave">
            Próxima sessão online
            <Info rotulo="Sobre o botão Entrar no Meet">
              O botão aparece 15 minutos antes da sessão e fica até o fim dela. O link é o da sessão
              na Agenda (o Google cria o do Meet quando o Google Agenda está ligado).
            </Info>
          </h2>
          <Link
            to="/pacientes/$id"
            params={{ id: s.paciente.id }}
            className="truncate text-sm font-semibold text-texto no-underline hover:underline"
          >
            {s.paciente.nome}
          </Link>
          <span className="text-xs text-texto-suave tabular-nums" role="status">
            {quandoTexto(s, agora)}
            {outras > 0 && ` · mais ${outras} online hoje`}
          </span>
        </div>
      </div>
      {aberto &&
        (s.link ? (
          <a
            href={s.link}
            target="_blank"
            rel="noreferrer"
            className={`${estiloBotao({ variante: 'primaria' })} max-sm:w-full`}
          >
            <Video size={16} aria-hidden />
            {rotuloEntrar(s.link)}
          </a>
        ) : (
          <Link
            to="/pacientes/$id/sessoes/$sessao"
            params={{ id: s.paciente.id, sessao: s.sessao.id }}
            className={`${estiloBotao()} max-sm:w-full`}
          >
            Pôr o link da chamada
          </Link>
        ))}
    </section>
  );
}

/** Na ficha: o botão da sessão online de hoje (destacado na hora de entrar). */
export function BotaoMeetFicha({ pacienteId }: { pacienteId: string }) {
  const { pacientes } = useSessao();
  const meu = useMemo(() => pacientes.filter((p) => p.id === pacienteId), [pacientes, pacienteId]);
  const { agora, lista } = useAgoraComLimiares(meu);
  const s = proximaOnline(lista, agora);
  if (!s?.link) return null;
  const aberto = naJanela(s, agora);
  return (
    <a
      href={s.link}
      target="_blank"
      rel="noreferrer"
      title={`Sessão online: ${quandoTexto(s, agora).toLowerCase()}`}
      className={estiloBotao({ variante: aberto ? 'primaria' : 'secundaria', tamanho: 'medio' })}
    >
      <Video size={16} aria-hidden />
      {rotuloEntrar(s.link)}
    </a>
  );
}
