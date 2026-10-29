// Sessão online (pedido do Bruno, 2026-10-29): a psicóloga marca a sessão como online, o Google
// Agenda cria o link do Meet e, só se ela marcar, manda o convite por e-mail ao paciente. O WhatsApp
// nunca sai sozinho: o botão abre o WhatsApp dela com a mensagem escrita e ela decide se envia.
import { Botao, CampoTexto } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { Copy, Mail, MessageCircle, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSituacaoAgenda } from '../app/agendaExterna';
import { mensagemSessao } from '../app/avisoSessao';
import { linkEmail, linkWhatsApp } from '../app/mensagens';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import type { SessaoCompleta } from '../banco/sessoes';
import type { Campos } from './FormSessao';

/** O Google Agenda está ligado e copiando as sessões: é ele quem cria o Meet e manda o convite. */
function useGoogleCopiando(): boolean | undefined {
  const [ligado, setLigado] = useState<boolean>();
  const situacao = useSituacaoAgenda('google').tipo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: lê de novo quando a agenda muda
  useEffect(() => {
    let vivo = true;
    void pedir('obterAgendasExternas', {}).then((l) => {
      if (vivo) setLigado(l.some((c) => c.provedor === 'google' && c.sessoes));
    });
    return () => {
      vivo = false;
    };
  }, [situacao]);
  return ligado;
}

export function CamposOnline({
  ficha,
  campos,
  mudar,
  erros,
  sessao,
}: {
  ficha: FichaPaciente;
  campos: Campos;
  mudar: <K extends keyof Campos>(k: K) => (v: Campos[K]) => void;
  erros: Record<string, string>;
  sessao?: SessaoCompleta | undefined;
}) {
  const google = useGoogleCopiando();
  const online = !!campos.online;
  const link = campos.link ?? '';
  return (
    <section
      aria-label="Sessão online"
      className="flex flex-col gap-3 rounded-ui border border-borda bg-superficie-elevada p-3"
    >
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={online}
          onChange={(e) => mudar('online')(e.target.checked)}
        />
        <Video size={16} aria-hidden className="text-primaria" />
        Sessão online (por vídeo)
      </label>
      {online && (
        <>
          {google === false && (
            <p className="m-0 rounded-ui bg-info-fundo px-3 py-2 text-xs text-primaria">
              Para o Psixia criar o link do Google Meet e mandar o convite, ligue o Google Agenda
              com "Copiar as sessões" em{' '}
              <Link to="/configuracoes/agenda" className="font-semibold text-primaria">
                Configurações › Agenda
              </Link>
              . Ou cole abaixo o link da sua sala.
            </p>
          )}
          <CampoTexto
            rotulo="Link da chamada"
            inputMode="url"
            value={link}
            onChange={(e) => mudar('link')(e.target.value)}
            erro={erros.link}
            placeholder={
              google ? 'O Google cria o link do Meet ao salvar' : 'https://meet.google.com/…'
            }
            ajuda={
              google && !link
                ? 'Deixe vazio: o Google Agenda cria o link do Meet sozinho.'
                : undefined
            }
          />
          <label
            className={`flex gap-2 text-sm ${google && ficha.email ? '' : 'text-texto-fraco'}`}
          >
            <input
              type="checkbox"
              checked={!!campos.convite && !!google && !!ficha.email}
              disabled={!google || !ficha.email}
              onChange={(e) => mudar('convite')(e.target.checked)}
            />
            <span>
              Enviar convite por e-mail
              {ficha.email ? ` para ${ficha.email}` : ''}
              <span className="block text-xs text-texto-suave">
                {!ficha.email
                  ? 'O paciente está sem e-mail no cadastro.'
                  : !google
                    ? 'Precisa do Google Agenda ligado.'
                    : 'O Google manda, da sua conta, o convite com o link. Se mudar o horário ou cancelar, o paciente é avisado também. Desmarcado, nada é enviado.'}
              </span>
            </span>
          </label>
          {erros.convite && (
            <p className="m-0 text-xs text-perigo" role="alert">
              {erros.convite}
            </p>
          )}
          {sessao?.online && <AvisarPaciente ficha={ficha} sessao={sessao} />}
        </>
      )}
    </section>
  );
}

/** Os botões para avisar o paciente da sessão já salva: nada é enviado sem a psicóloga tocar. */
export function AvisarPaciente({
  ficha,
  sessao,
}: {
  ficha: FichaPaciente;
  sessao: SessaoCompleta;
}) {
  const [profissional, setProfissional] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    void pedir('obterProfissional', {}).then((p) => setProfissional(p?.nome || null));
  }, []);
  if (!sessao.data) return null;
  const link = sessao.link_reuniao ?? null;
  const texto = mensagemSessao({
    paciente: ficha.nome,
    data: sessao.data,
    hora: sessao.hora_inicio,
    link,
    profissional,
  });

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {}
  }

  return (
    <div className="flex flex-col gap-2 border-t border-borda-suave pt-3">
      <p className="m-0 text-sm" role="status">
        {link ? (
          <>
            Link:{' '}
            <a href={link} target="_blank" rel="noreferrer" className="break-all text-primaria">
              {link}
            </a>
          </>
        ) : (
          <span className="text-texto-suave">
            Esperando o Google criar o link do Meet (alguns segundos, com internet)…
          </span>
        )}
      </p>
      {sessao.convite_email && (
        <p className="m-0 text-xs text-texto-suave">
          Convite por e-mail: o Google envia para {sessao.convite_email}.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-ui bg-primaria px-3.5 text-sm font-semibold text-sobre-primaria no-underline"
          >
            <Video size={16} aria-hidden />
            Entrar na chamada
          </a>
        )}
        {ficha.celular_e164 ? (
          <a
            href={linkWhatsApp(ficha.celular_e164, texto)}
            target="_blank"
            rel="noreferrer"
            title="Abre o seu WhatsApp com a mensagem escrita; você revisa e envia"
            className="inline-flex h-10 items-center gap-1.5 rounded-ui bg-superficie px-3.5 text-sm font-medium text-texto no-underline hover:bg-borda"
          >
            <MessageCircle size={16} aria-hidden />
            Avisar pelo WhatsApp
          </a>
        ) : (
          <Botao disabled title="O paciente está sem celular no cadastro">
            <MessageCircle size={16} aria-hidden />
            Sem celular
          </Botao>
        )}
        {ficha.email && !sessao.convite_email && (
          <a
            href={linkEmail(ficha.email, 'Sua sessão online', texto)}
            className="inline-flex h-10 items-center gap-1.5 rounded-ui bg-superficie px-3.5 text-sm font-medium text-texto no-underline hover:bg-borda"
          >
            <Mail size={16} aria-hidden />
            Escrever e-mail
          </a>
        )}
        <Botao onClick={() => void copiar()}>
          <Copy size={16} aria-hidden />
          {copiado ? 'Copiada' : 'Copiar mensagem'}
        </Botao>
      </div>
      <p className="m-0 text-xs text-texto-fraco">
        O WhatsApp e o e-mail abrem com a mensagem pronta; nada sai sem você enviar.
      </p>
    </div>
  );
}
