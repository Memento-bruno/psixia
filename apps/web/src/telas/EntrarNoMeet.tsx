// Entrar no Meet rápido (grupo meet-nfse, 06/11). No Início, o cartão "Próxima sessão" (em
// DiaDeHoje.tsx) mostra "Entrar no Meet" de 15 minutos antes até o fim da sessão; aqui fica o
// mesmo botão da ficha, quando o paciente tem sessão online hoje. Nada de consulta nova: usa a
// lista que o app já tem e recalcula ao abrir, ao voltar para a tela e com um único timer local
// até o próximo limiar (app/meet.ts).
import { estiloBotao } from '@psixia/ui';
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
