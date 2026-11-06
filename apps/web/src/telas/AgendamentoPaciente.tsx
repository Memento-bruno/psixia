// Configurações › Google Agenda e Outlook, parte de baixo (Grupo F, pedido do Bruno, 06/11):
// - o horário de atendimento, para a Agenda achar os horários livres e sugerir a lista de espera;
// - o link da página de agendamento da própria psicóloga (Google Agenda ou Calendly), que vira a
//   variável {link_agendamento} das mensagens. Os horários que os pacientes reservam por lá já
//   aparecem na Agenda pela leitura das outras agendas; num deles, "Transformar em sessão".
import { Botao, CampoTexto, estiloBotao, Info } from '@psixia/ui';
import { CalendarCheck, Clock } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { gravarPreferencias, usePreferencias } from '../app/preferencias';
import { ErroBanco } from '../banco/cliente';
import { BotaoCopiar } from './KitWhatsApp';

const DIAS = [
  { valor: 1, curto: 'seg', longo: 'segunda' },
  { valor: 2, curto: 'ter', longo: 'terça' },
  { valor: 3, curto: 'qua', longo: 'quarta' },
  { valor: 4, curto: 'qui', longo: 'quinta' },
  { valor: 5, curto: 'sex', longo: 'sexta' },
  { valor: 6, curto: 'sáb', longo: 'sábado' },
  { valor: 0, curto: 'dom', longo: 'domingo' },
];

export function PreferenciasAgenda() {
  return (
    <>
      <HorarioAtendimento />
      <LinkAgendamento />
    </>
  );
}

function HorarioAtendimento() {
  const prefs = usePreferencias();
  const [dias, setDias] = useState<number[]>([1, 2, 3, 4, 5]);
  const [de, setDe] = useState('08:00');
  const [ate, setAte] = useState('18:00');
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  useEffect(() => {
    if (!prefs.expediente) return;
    setDias(prefs.expediente.dias);
    setDe(prefs.expediente.de);
    setAte(prefs.expediente.ate);
  }, [prefs.expediente]);

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    setErro(undefined);
    setSalvo(false);
    try {
      await gravarPreferencias({ expediente: { dias, de, ate } });
      setSalvo(true);
    } catch (x) {
      if (x instanceof ErroBanco && x.codigo === 'invalido') setErro(x.campos.expediente);
      else throw x;
    }
  }

  return (
    <form
      onSubmit={(ev) => void salvar(ev)}
      noValidate
      aria-label="Horário de atendimento"
      className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <h2 className="m-0 flex items-center gap-2 text-[15px] font-semibold">
        <Clock size={18} aria-hidden className="text-primaria" />
        Horário de atendimento
        <Info rotulo="Sobre o horário de atendimento">
          Os dias e o horário em que você atende. Com eles, a Agenda (visão Dia) mostra os horários
          vazios e quem da lista de espera combina com cada um. Também entra nos textos do Kit
          WhatsApp Business.
        </Info>
      </h2>
      <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
        <legend className="mb-1.5 p-0 text-sm font-medium">Dias</legend>
        <div className="flex flex-wrap gap-1.5">
          {DIAS.map((d) => {
            const ligado = dias.includes(d.valor);
            return (
              <button
                key={d.valor}
                type="button"
                aria-pressed={ligado}
                aria-label={d.longo}
                onClick={() =>
                  setDias(ligado ? dias.filter((x) => x !== d.valor) : [...dias, d.valor])
                }
                className={estiloBotao({
                  variante: ligado ? 'suave' : 'secundaria',
                  tamanho: 'pequeno',
                })}
              >
                {d.curto}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
        <CampoTexto rotulo="Das" type="time" value={de} onChange={(e) => setDe(e.target.value)} />
        <CampoTexto rotulo="Até" type="time" value={ate} onChange={(e) => setAte(e.target.value)} />
      </div>
      {erro && (
        <p role="alert" className="m-0 text-sm text-perigo">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Botao type="submit" variante="primaria">
          Salvar horário
        </Botao>
        {prefs.expediente && (
          <Botao
            variante="fantasma"
            onClick={() =>
              void gravarPreferencias({ expediente: null }).then(() => setSalvo(false))
            }
          >
            Não usar
          </Botao>
        )}
        {salvo && (
          <span role="status" className="text-sm text-sucesso">
            Salvo.
          </span>
        )}
      </div>
    </form>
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
