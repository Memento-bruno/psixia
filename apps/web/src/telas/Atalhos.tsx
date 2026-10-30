// Atalhos no alto de todas as telas (pedido do Bruno, 2026-10-23): cadastrar um paciente e marcar
// uma sessão sem precisar ir antes a Pacientes ou à Agenda. "Agendar" (30/10) só reserva o horário;
// na ficha de um paciente, já vem com ele escolhido.
import { hojeLocal } from '@psieasy/core';
import { Link, useLocation, useParams } from '@tanstack/react-router';
import { CalendarClock, CalendarPlus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useSessao } from '../app/sessao';
import { EscolherPaciente } from './Agenda';
import { AgendarSessao } from './AgendarSessao';

const BASE =
  'flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-ui px-2.5 text-sm font-semibold no-underline xl:px-3';

export function Atalhos() {
  const { pacientes } = useSessao();
  const [escolher, setEscolher] = useState(false);
  const [agendar, setAgendar] = useState(false);
  const { id } = useParams({ strict: false }) as { id?: string };
  const { pathname } = useLocation();
  return (
    <>
      <Link
        to="/pacientes/novo"
        aria-label="Novo paciente"
        title="Cadastrar um paciente"
        className={`${BASE} border border-borda bg-superficie-elevada text-texto hover:border-primaria`}
      >
        <UserPlus size={17} aria-hidden />
        <span className="hidden 2xl:inline">Novo paciente</span>
      </Link>
      <button
        type="button"
        aria-label="Agendar nova sessão"
        title="Reservar um horário na agenda"
        onClick={() => setAgendar(true)}
        className={`${BASE} border border-borda bg-superficie-elevada text-texto hover:border-primaria`}
      >
        <CalendarClock size={17} aria-hidden />
        <span className="hidden 2xl:inline">Agendar nova sessão</span>
      </button>
      <button
        type="button"
        aria-label="Nova sessão"
        title="Marcar uma sessão"
        onClick={() => setEscolher(true)}
        className={`${BASE} bg-primaria text-sobre-primaria hover:opacity-90`}
      >
        <CalendarPlus size={17} aria-hidden />
        <span className="hidden 2xl:inline">Nova sessão</span>
      </button>
      {escolher && (
        <EscolherPaciente
          data={hojeLocal()}
          pacientes={pacientes}
          aoFechar={() => setEscolher(false)}
        />
      )}
      {agendar && (
        <AgendarSessao
          data={hojeLocal()}
          pacienteId={id}
          naAgenda={pathname.endsWith('/agenda')}
          aoFechar={() => setAgendar(false)}
        />
      )}
    </>
  );
}
