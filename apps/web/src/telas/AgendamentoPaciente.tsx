// Configurações › Google Agenda e Outlook, parte de baixo (Grupo F, pedido do Bruno, 06/11):
// - o horário de atendimento (desde 15/11 em HorarioAtendimento.tsx: vários períodos, pausas e
//   folgas), para a Agenda achar os horários livres e sugerir a lista de espera;
// - o link da página de agendamento da própria psicóloga (Google Agenda ou Calendly), que vira a
//   variável {link_agendamento} das mensagens. Os horários que os pacientes reservam por lá já
//   aparecem na Agenda pela leitura das outras agendas; num deles, "Transformar em sessão".
import { Botao, CampoTexto, Info } from '@psixia/ui';
import { CalendarCheck } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { gravarPreferencias, usePreferencias } from '../app/preferencias';
import { ErroBanco } from '../banco/cliente';
import { AgendaPublicaConfig } from './AgendaPublica';
import { HorarioAtendimentoConfig } from './HorarioAtendimento';
import { BotaoCopiar } from './KitWhatsApp';

export function PreferenciasAgenda() {
  return (
    <>
      <HorarioAtendimentoConfig />
      <AgendaPublicaConfig />
      <LinkAgendamento />
    </>
  );
}

function LinkAgendamento() {
  const prefs = usePreferencias();
  const [link, setLink] = useState<string | null>(null);
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  const valor = link ?? prefs.linkAgendamento ?? '';

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    setErro(undefined);
    setSalvo(false);
    try {
      await gravarPreferencias({ linkAgendamento: valor });
      setLink(null);
      setSalvo(true);
    } catch (x) {
      if (x instanceof ErroBanco && x.codigo === 'invalido') setErro(x.campos.linkAgendamento);
      else throw x;
    }
  }

  return (
    <form
      onSubmit={(ev) => void salvar(ev)}
      noValidate
      aria-label="Agendamento pelo paciente"
      className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <h2 className="m-0 flex items-center gap-2 text-[15px] font-semibold">
        <CalendarCheck size={18} aria-hidden className="text-primaria" />
        Agendamento pelo paciente
        <Info rotulo="Como criar a página de agendamento">
          <span className="flex flex-col gap-1.5">
            <span>
              No Google Agenda (grátis na conta Google): no computador, abra calendar.google.com,
              toque em Criar › Agenda de horários, escolha os dias, o horário e a duração da sessão
              e salve. Depois abra a agenda criada, toque em Compartilhar e copie o link da página
              de agendamento.
            </span>
            <span>
              No Calendly (tem plano grátis): crie um tipo de evento com a duração da sessão, ligue
              a sua agenda e copie o link do evento.
            </span>
            <span>
              Cole o link aqui. Ele vira {'{link_agendamento}'} nas mensagens das campanhas e no Kit
              WhatsApp Business. Quando alguém marca, o horário aparece na Agenda do Psixia (com o
              Google Agenda ou o Outlook ligado acima); toque nele e em “Transformar em sessão”.
            </span>
          </span>
        </Info>
      </h2>
      <CampoTexto
        rotulo="Link da sua página de agendamento"
        type="url"
        inputMode="url"
        value={valor}
        onChange={(e) => {
          setSalvo(false);
          setLink(e.target.value);
        }}
        erro={erro}
        placeholder="https://calendar.app.google/…"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Botao type="submit" variante="primaria">
          Salvar link
        </Botao>
        {prefs.linkAgendamento && (
          <BotaoCopiar texto={prefs.linkAgendamento} rotulo="link de agendamento" />
        )}
        {salvo && (
          <span role="status" className="text-sm text-sucesso">
            Salvo.
          </span>
        )}
      </div>
      <p className="m-0 text-xs text-texto-suave">
        Nas mensagens, use a variável {'{link_agendamento}'}.
      </p>
    </form>
  );
}
