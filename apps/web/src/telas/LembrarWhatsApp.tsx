// "Lembrar no WhatsApp" (relatório de usabilidade, item 6, aprovado pelo Bruno em 06/11): um botão
// verde na sessão marcada, na Agenda e na ficha do paciente. Abre o WhatsApp da psicóloga com a
// mensagem pronta; nada sai sem ela tocar em enviar. Lembrete de sessão de amanhã conta como contato
// da campanha "Lembrete da sessão de amanhã", para ela não lembrar duas vezes.
import { hojeLocal, linkHttps } from '@psixia/core';
import { estiloBotao, type TamanhoBotao } from '@psixia/ui';
import { MessageCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { somarDias } from '../app/analises';
import { conviteProxima, lembreteSessao } from '../app/avisoSessao';
import { linkWhatsApp } from '../app/mensagens';
import { pedir } from '../banco/cliente';
import type { SessaoResumo } from '../banco/consultas';

/** Campanha de lembrete que já existe: o toque aqui fica registrado nela. */
const CAMPANHA_LEMBRETE = 'sessao_amanha';

// O nome que assina as mensagens: lido uma vez a cada meio minuto, não uma vez por linha da Agenda.
let cache: { em: number; nome: Promise<string | null> } | null = null;
function lerProfissional(): Promise<string | null> {
  if (!cache || Date.now() - cache.em > 30_000)
    cache = {
      em: Date.now(),
      nome: pedir('obterProfissional', {})
        .then((p) => p?.nome?.trim() || null)
        .catch(() => null),
    };
  return cache.nome;
}

function useProfissional(): string | null {
  const [nome, setNome] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void lerProfissional().then((n) => {
      if (vivo) setNome(n);
    });
    return () => {
      vivo = false;
    };
  }, []);
  return nome;
}

/** Sessão que ainda vai acontecer (hoje ou depois) e sem presença marcada: dá para lembrar. */
export const lembravel = (s: Pick<SessaoResumo, 'data' | 'presenca'>, hoje = hojeLocal()) =>
  !!s.data && s.data >= hoje && s.presenca === null;

/** A próxima sessão marcada (hoje ou depois, sem presença), a mais cedo. */
export function proximaMarcada<T extends Pick<SessaoResumo, 'data' | 'presenca' | 'hora_inicio'>>(
  sessoes: readonly T[],
  hoje = hojeLocal(),
): T | undefined {
  return sessoes
    .filter((s) => lembravel(s, hoje))
    .sort(
      (a, b) =>
        (a.data ?? '').localeCompare(b.data ?? '') ||
        (a.hora_inicio ?? '99').localeCompare(b.hora_inicio ?? '99'),
    )[0];
}

type SessaoParaLembrar = Pick<SessaoResumo, 'data' | 'hora_inicio' | 'online' | 'link_reuniao'>;

export function LembrarNoWhatsApp({
  paciente,
  sessao,
  tamanho = 'medio',
  curto = false,
}: {
  paciente: { id: string; nome: string; celular: string | null | undefined };
  /** Sem sessão: convida para marcar a próxima. */
  sessao: SessaoParaLembrar | null | undefined;
  tamanho?: TamanhoBotao;
  /** Só o ícone (linha da Agenda com Veio/Faltou ao lado). */
  curto?: boolean;
}) {
  const profissional = useProfissional();
  if (!paciente.celular) return null;
  const hoje = hojeLocal();
  const texto = sessao?.data
    ? lembreteSessao({
        paciente: paciente.nome,
        data: sessao.data,
        hora: sessao.hora_inicio,
        link: sessao.online ? linkHttps(sessao.link_reuniao) : null,
        profissional,
        hoje,
      })
    : conviteProxima(paciente.nome, profissional);
  const amanha = !!sessao?.data && sessao.data === somarDias(hoje, 1);
  const titulo = sessao?.data
    ? 'Abre o seu WhatsApp com o lembrete da sessão escrito; você revisa e envia'
    : 'Sem sessão marcada: abre o seu WhatsApp com o convite para marcar a próxima';
  return (
    <a
      href={linkWhatsApp(paciente.celular, texto)}
      target="_blank"
      rel="noreferrer"
      title={titulo}
      aria-label={curto ? `${paciente.nome}: lembrar no WhatsApp` : undefined}
      onClick={() => {
        if (amanha)
          void pedir('registrarContatos', {
            contatos: [
              { paciente: paciente.id, campanha: CAMPANHA_LEMBRETE, canal: 'whatsapp', em: hoje },
            ],
          }).catch(() => {});
      }}
      className={estiloBotao({ variante: 'sucesso', tamanho, icone: curto })}
    >
      <MessageCircle size={16} aria-hidden />
      {!curto && (sessao?.data ? 'Lembrar no WhatsApp' : 'Convidar no WhatsApp')}
    </a>
  );
}
