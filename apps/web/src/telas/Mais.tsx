import { aplicarTema, Botao, Cabecalho, Info, lerTema, Segmentado, type Tema } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import {
  BadgeCheck,
  Building2,
  CalendarSync,
  ChevronRight,
  ClipboardList,
  FileText,
  HardDriveDownload,
  History,
  LifeBuoy,
  LogOut,
  type LucideIcon,
  Palette,
  RefreshCw,
  Sheet,
  ShieldCheck,
  SunMoon,
  TextSearch,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { BLOQUEIO_MINUTOS, useSessao } from '../app/sessao';
import { useSincronia } from '../app/sincronia';
import { FazerBackup, RestaurarBackup } from './Backup';
import { ImportarDados } from './Importar';

export function TelaMais() {
  const { sair, definirSituacao, recarregar } = useSessao();
  const sync = useSincronia();
  const [tema, setTema] = useState<Tema>(lerTema);
  const mudarTema = (t: Tema) => {
    aplicarTema(t);
    setTema(t);
  };
  return (
    <>
      <Cabecalho
        titulo="Configurações"
        acao={
          <Botao onClick={() => void sair()}>
            <LogOut size={16} aria-hidden />
            Sair
          </Botao>
        }
      />
      <div className="grid grid-cols-2 gap-3 p-4 xl:grid-cols-3">
        <ItemConfig to="/configuracoes/sincronizacao" icone={RefreshCw} titulo="Sincronização">
          {sync.situacao?.ligada
            ? sync.situacao.conflitos > 0
              ? `Ligada · ${sync.situacao.conflitos} texto(s) em conflito`
              : 'Ligada: computador e celular com os mesmos dados'
            : 'Usar os mesmos dados no computador e no celular'}
        </ItemConfig>
        <ItemConfig
          to="/configuracoes/agenda"
          icone={CalendarSync}
          titulo="Google Agenda e Outlook"
        >
          As sessões da Agenda também na agenda do celular
        </ItemConfig>
        <ItemConfig
          to="/configuracoes/profissional"
          icone={BadgeCheck}
          titulo="Dados profissionais"
        >
          Nome, CRP, logo e assinatura dos documentos
        </ItemConfig>
        <ItemConfig
          to="/configuracoes/convenios"
          icone={Building2}
          titulo="Tipos de paciente e convênios"
        >
          Particular, convênio, plataforma: mensalidade e desconto de cada um
        </ItemConfig>
        <ItemConfig to="/configuracoes/identidade" icone={Palette} titulo="Identidade da clínica">
          A cor e o logo da clínica no app e nos documentos
        </ItemConfig>
        <ItemConfig to="/configuracoes/documentos" icone={FileText} titulo="Modelos de documento">
          O texto do recibo e da declaração, e documentos novos como atestado
        </ItemConfig>
        <ItemConfig to="/configuracoes/formularios" icone={ClipboardList} titulo="Formulários">
          Montar a anamnese, o histórico e formulários novos do seu jeito
        </ItemConfig>
        <ItemConfig to="/configuracoes/lixeira" icone={Trash2} titulo="Lixeira">
          Pacientes e sessões apagados, para restaurar
        </ItemConfig>
        <ItemConfig to="/configuracoes/planilhas" icone={Sheet} titulo="Planilhas">
          Exportar para o Excel e cadastrar pacientes de uma planilha
        </ItemConfig>
        <ItemConfig to="/configuracoes/palavras" icone={TextSearch} titulo="Palavras ignoradas">
          As que não contam nas palavras mais frequentes do painel
        </ItemConfig>
        <ItemConfig to="/configuracoes/seguranca" icone={ShieldCheck} titulo="Segurança">
          Conta por onde o Psixia entra e a digital. O app se bloqueia sozinho depois de{' '}
          {BLOQUEIO_MINUTOS} minutos sem uso.
        </ItemConfig>
        <ItemConfig to="/configuracoes/ajuda" icone={LifeBuoy} titulo="Ajuda e suporte">
          Dúvidas comuns e como pedir ajuda sem mandar dado de paciente
        </ItemConfig>
        <CardSecao>
          <TituloSecao icone={SunMoon}>
            Aparência
            <Info rotulo="Sobre a aparência">
              Automático segue o tema do celular ou do computador.
            </Info>
          </TituloSecao>
          <Segmentado<Tema>
            rotulo="Tema"
            valor={tema}
            aoMudar={mudarTema}
            opcoes={[
              { valor: 'claro', rotulo: 'Claro' },
              { valor: 'escuro', rotulo: 'Escuro' },
              { valor: 'automatico', rotulo: 'Automático' },
            ]}
          />
        </CardSecao>
        <CardSecao>
          <TituloSecao icone={HardDriveDownload}>Backup</TituloSecao>
          <FazerBackup />
          <details className="mt-1">
            <summary className="cursor-pointer text-sm text-primaria">Restaurar um backup</summary>
            <div className="pt-3">
              <RestaurarBackup
                substitui
                aoRestaurar={(s) => {
                  definirSituacao(s);
                  void recarregar();
                }}
              />
            </div>
          </details>
        </CardSecao>
        <CardSecao>
          <TituloSecao icone={History}>Dados da versão antiga</TituloSecao>
          <ImportarDados mostrarExemplo={false} className="" />
        </CardSecao>
      </div>
    </>
  );
}

/** O ícone de cada item, num quadradinho da cor da clínica. */
function Selo({ icone: Icone }: { icone: LucideIcon }) {
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
    >
      <Icone size={18} />
    </span>
  );
}

function ItemConfig({
  to,
  icone,
  titulo,
  children,
}: {
  to: string;
  icone: LucideIcon;
  titulo: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="group flex min-h-11 flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4 text-texto no-underline transition-colors hover:border-primaria hover:bg-superficie"
    >
      <span className="flex items-center justify-between gap-3">
        <Selo icone={icone} />
        <ChevronRight
          size={16}
          aria-hidden
          className="hidden text-texto-fraco group-hover:text-primaria sm:block"
        />
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-sm font-semibold">{titulo}</span>
        {/* No celular só o título, para caberem dois cards por linha. */}
        <span className="hidden text-xs text-texto-suave sm:block">{children}</span>
      </span>
    </Link>
  );
}

/** Card de uma configuração que se resolve ali mesmo (tema, backup, importar). */
function CardSecao({ children }: { children: ReactNode }) {
  return (
    <section className="col-span-2 flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 sm:col-span-1">
      {children}
    </section>
  );
}

function TituloSecao({ icone, children }: { icone: LucideIcon; children: ReactNode }) {
  return (
    <h2 className="m-0 flex items-center gap-3 text-sm font-semibold">
      <Selo icone={icone} />
      {children}
    </h2>
  );
}
