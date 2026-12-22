// Atalhos no alto de todas as telas (pedido do Bruno, 2026-10-23): cadastrar um paciente e marcar
// uma sessão sem precisar ir antes a Pacientes ou à Agenda. "Agendar" (30/10) só reserva o horário;
// na ficha de um paciente, já vem com ele escolhido.

import { hojeLocal } from '@psixia/core';
import { estiloBotao } from '@psixia/ui';
import { Link, useLocation, useParams } from '@tanstack/react-router';
import { CalendarClock, CalendarPlus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useSessao } from '../app/sessao';
import { EscolherPaciente } from './Agenda';
import { AgendarSessao } from './AgendarSessao';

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
        className={`${estiloBotao({ variante: 'secundaria' })} max-xl:w-[42px] max-xl:px-0 max-md:w-11`}
      >
        <UserPlus size={17} aria-hidden />
        <span className="hidden xl:inline">Novo paciente</span>
      </Link>
      <button
        type="button"
        aria-label="Agendar nova sessão"
        title="Reservar um horário na agenda"
        onClick={() => setAgendar(true)}
        className={`${estiloBotao({ variante: 'secundaria' })} max-[1700px]:w-[42px] max-[1700px]:px-0 max-md:w-11`}
      >
        <CalendarClock size={17} aria-hidden />
        <span className="hidden min-[1700px]:inline">Agendar nova sessão</span>
      </button>
      <button
        type="button"
        aria-label="Nova sessão"
        title="Marcar uma sessão"
        onClick={() => setEscolher(true)}
        className={`${estiloBotao({ variante: 'primaria' })} max-xl:w-[42px] max-xl:px-0 max-md:w-11`}
      >
        <CalendarPlus size={17} aria-hidden />
        <span className="hidden xl:inline">Nova sessão</span>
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
          // Só na ficha o $id é de paciente (em Configurações é de formulário, documento...).
          pacienteId={pathname.startsWith('/pacientes/') ? id : undefined}
          naAgenda={pathname.endsWith('/agenda')}
          aoFechar={() => setAgendar(false)}
        />
      )}
    </>
  );
}
