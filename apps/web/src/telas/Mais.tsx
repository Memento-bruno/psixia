import { aplicarTema, Botao, Cabecalho, Info, lerTema, Segmentado, type Tema } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  BadgeCheck,
  BookOpen,
  Building2,
  CalendarSync,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Database,
  FileText,
  KeyRound,
  LifeBuoy,
  LogOut,
  type LucideIcon,
  Mic,
  MonitorX,
  Network,
  Palette,
  RefreshCw,
  Scale,
  ShieldCheck,
  SunMoon,
  TextSearch,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { emDemonstracao } from '../app/demonstracao';
import {
  COBRANCA_LIGADA,
  dataLonga,
  licencaVencida,
  NOME_TIPO,
  SEM_PRAZO,
  useLicenca,
} from '../app/licenca';
import { BLOQUEIO_MINUTOS, useSessao } from '../app/sessao';
import { useSincronia } from '../app/sincronia';

export function TelaMais() {
  const { sair } = useSessao();
  const sync = useSincronia();
  // Demonstração: sem os itens que dependem de conta, nuvem ou apagar dados.
  const demo = emDemonstracao();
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
          demo ? undefined : (
            <Botao onClick={() => void sair()}>
              <LogOut size={16} aria-hidden />
              Sair
            </Botao>
          )
        }
      />
      <div className="flex flex-col gap-6 p-4">
        {/* Em grupos (relatório de usabilidade, item 12, aprovado pelo Bruno em 06/11), cada
            grupo na ordem da jornada de quem começa (pedido de 31/10). Os nomes dos cards não
            mudaram; só "Sair e limpar" ficou mais claro. A Lixeira fecha a lista. */}
        <Grupo titulo="Meus dados">
          <ItemConfig
            to="/configuracoes/profissional"
            icone={BadgeCheck}
            titulo="Dados profissionais"
          >
            Nome, CRP, Pix, logo e assinatura dos documentos
          </ItemConfig>
          <ItemConfig to="/configuracoes/identidade" icone={Palette} titulo="Identidade da clínica">
            A cor e o logo da clínica no app e nos documentos
          </ItemConfig>
          {!demo && (
            <ItemConfig
              to="/configuracoes/agenda"
              icone={CalendarSync}
              titulo="Google Agenda e Outlook"
            >
              As sessões na agenda do celular e o link para agendar
            </ItemConfig>
          )}
          <ItemConfig to="/configuracoes/horarios" icone={Clock} titulo="Horários de atendimento">
            Dias e horas em que você atende, pausas, folgas e férias
          </ItemConfig>
          <ItemConfig
            to="/configuracoes/convenios"
            icone={Building2}
            titulo="Tipos de paciente e convênios"
          >
            Particular, convênio, plataforma: mensalidade e desconto de cada um
          </ItemConfig>
        </Grupo>
        <Grupo titulo="Documentos">
          <ItemConfig to="/configuracoes/documentos" icone={FileText} titulo="Modelos de documento">
            Recibo, declaração, contrato, termos de consentimento e modelos seus
          </ItemConfig>
          <ItemConfig to="/configuracoes/rede" icone={Network} titulo="Rede de encaminhamento">
            Psiquiatras, CAPS e outros contatos usados na carta de encaminhamento
          </ItemConfig>
          <ItemConfig to="/configuracoes/formularios" icone={ClipboardList} titulo="Formulários">
            Montar a anamnese, o histórico e formulários novos do seu jeito
          </ItemConfig>
          <ItemConfig
            to="/configuracoes/questionarios"
            icone={ClipboardCheck}
            titulo="Questionários"
          >
            Escalas e inventários com pontuação: o Psixia soma e mostra o resultado
          </ItemConfig>
          <ItemConfig to="/configuracoes/tarefas" icone={BookOpen} titulo="Tarefas para casa">
            Os textos das tarefas que o paciente responde entre as sessões
          </ItemConfig>
          <ItemConfig to="/configuracoes/transcricao" icone={Mic} titulo="Transcrição e IA">
            De quem é a voz transcrita e o modelo da evolução (CFP, SOAP, DAP, BIRP ou o seu)
          </ItemConfig>
        </Grupo>
        <Grupo titulo="Cópia de segurança e conta">
          {!demo && (
            <ItemConfig to="/configuracoes/banco" icone={Database} titulo="Banco de dados">
              Backup, importar da versão antiga, planilhas, banco de exemplo e apagar o banco atual
            </ItemConfig>
          )}
          {!demo && (
            <ItemConfig to="/configuracoes/sincronizacao" icone={RefreshCw} titulo="Sincronização">
              {sync.situacao?.ligada
                ? sync.situacao.conflitos > 0
                  ? `Ligada · ${sync.situacao.conflitos} texto(s) em conflito`
                  : 'Ligada: computador e celular com os mesmos dados'
                : 'Usar os mesmos dados no computador e no celular'}
            </ItemConfig>
          )}
          {COBRANCA_LIGADA && (
            <ItemConfig to="/configuracoes/licenca" icone={KeyRound} titulo="Licença">
              <TextoLicenca />
            </ItemConfig>
          )}
          {!demo && (
            <ItemConfig to="/configuracoes/seguranca" icone={ShieldCheck} titulo="Segurança">
              Conta por onde o Psixia entra, a digital e o código do autenticador. O app se bloqueia
              sozinho depois de {BLOQUEIO_MINUTOS} minutos sem uso.
            </ItemConfig>
          )}
          <ItemConfig to="/configuracoes/lgpd" icone={Scale} titulo="Prontuário e LGPD">
            Guarda de 5 anos, aviso de privacidade e destino dos arquivos
          </ItemConfig>
          {!demo && (
            <ItemConfig
              to="/configuracoes/sair"
              icone={MonitorX}
              titulo="Sair e apagar o Psixia deste aparelho"
            >
              Só em computador emprestado. Seus pacientes continuam guardados na sua conta.
            </ItemConfig>
          )}
        </Grupo>
        <Grupo titulo="Avançado">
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
          <ItemConfig to="/configuracoes/palavras" icone={TextSearch} titulo="Palavras ignoradas">
            As que não contam nas palavras mais frequentes do painel
          </ItemConfig>
          <ItemConfig to="/configuracoes/ajuda" icone={LifeBuoy} titulo="Ajuda e suporte">
            Dúvidas comuns e como pedir ajuda sem mandar dado de paciente
          </ItemConfig>
          <ItemConfig to="/configuracoes/lixeira" icone={Trash2} titulo="Lixeira">
            Pacientes, sessões e anexos apagados, para restaurar ou apagar de vez
          </ItemConfig>
        </Grupo>
      </div>
    </>
  );
}

/** Um grupo de cards com o nome em cima, no estilo dos rótulos do Clínico. */
function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-2">
      <h2 className="m-0 px-1 text-xs font-semibold tracking-wide text-texto-suave uppercase">
        {titulo}
      </h2>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{children}</div>
    </section>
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

/** Card de uma configuração que se resolve ali mesmo (tema). */
function CardSecao({ children }: { children: ReactNode }) {
  return (
    <section className="col-span-2 flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 sm:col-span-1">
      {children}
    </section>
  );
}

function TituloSecao({ icone, children }: { icone: LucideIcon; children: ReactNode }) {
  return (
    <h3 className="m-0 flex items-center gap-3 text-sm font-semibold">
      <Selo icone={icone} />
      {children}
    </h3>
  );
}

/** A linha do card Licença: teste até tal dia, paga até tal dia, vencida. */
function TextoLicenca() {
  const { licenca } = useLicenca();
  if (!licenca) return <>Teste grátis, planos de 1, 2 e 3 anos e pagamento</>;
  if (licencaVencida(Date.now(), licenca)) return <>Vencida: renove para criar registros novos</>;
  if (licenca.ate >= SEM_PRAZO) return <>{NOME_TIPO[licenca.tipo]}, sem prazo</>;
  return (
    <>
      {NOME_TIPO[licenca.tipo]} até {dataLonga(licenca.ate)}
    </>
  );
}
