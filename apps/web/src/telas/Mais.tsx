import { dataBr } from '@psixia/core';
import { aplicarTema, Botao, CampoBusca, Info, lerTema, Segmentado, type Tema } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  BadgeCheck,
  BookOpen,
  Building2,
  CalendarSync,
  Check,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Database,
  FileText,
  KeyRound,
  Landmark,
  LifeBuoy,
  LogOut,
  type LucideIcon,
  Mic,
  MonitorX,
  Network,
  Palette,
  Pencil,
  RefreshCw,
  Scale,
  ShieldCheck,
  SunMoon,
  TextSearch,
  Trash2,
  UserRound,
} from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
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
import { pedir } from '../banco/cliente';
import type { DadosProfissional } from '../banco/profissional';

/** O estado de cada configuração, numa etiqueta ao lado do nome (layout novo, 22/12). */
type Estado = { texto: string; tom: 'bom' | 'falta' | 'neutro' };

type Item = {
  to: string;
  icone: LucideIcon;
  titulo: string;
  texto: ReactNode;
  /** Palavras a mais para a busca achar ("férias" acha Horários de atendimento). */
  busca?: string;
  estado?: Estado | undefined;
  perigo?: boolean;
};

/** O que falta para o app ficar pronto: lido uma vez ao abrir a tela. */
type Pronto = {
  profissional: DadosProfissional | null;
  pix: boolean;
  agenda: boolean;
  backup: string | null;
};

const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function TelaMais() {
  const { sair } = useSessao();
  const sync = useSincronia();
  const [tema, setTema] = useState<Tema>(lerTema);
  const [busca, setBusca] = useState('');
  const [pronto, setPronto] = useState<Pronto>();
  const mudarTema = (t: Tema) => {
    aplicarTema(t);
    setTema(t);
  };
  useEffect(() => {
    let vivo = true;
    void Promise.all([
      pedir('obterProfissional', {}),
      pedir('obterPix', {}),
      pedir('obterAgendasExternas', {}),
      pedir('ultimoBackup', {}),
    ]).then(([profissional, pix, agendas, backup]) => {
      if (!vivo) return;
      setPronto({
        profissional,
        pix: !!pix.chave,
        agenda: agendas.some((a) => a.sessoes || a.compromissos),
        backup,
      });
    });
    return () => {
      vivo = false;
    };
  }, []);

  const nome = pronto?.profissional?.nome.trim() ?? '';
  const crp = pronto?.profissional?.crp.trim() ?? '';
  const sincroniaLigada = !!sync.situacao?.ligada;
  const conflitos = sync.situacao?.conflitos ?? 0;
  const dadosProntos = !!nome && !!crp;
  const estadoDe = (ok: boolean, sim = 'Pronto', nao = 'Falta preencher'): Estado | undefined =>
    pronto ? { texto: ok ? sim : nao, tom: ok ? 'bom' : 'falta' } : undefined;

  // Em grupos (relatório de usabilidade, item 12, aprovado pelo Bruno em 06/11), cada grupo na
  // ordem da jornada de quem começa (pedido de 31/10). Os nomes dos cards não mudaram; só "Sair
  // e limpar" ficou mais claro. A Lixeira fecha a lista.
  const grupos: { titulo: string; sub: string; itens: Item[] }[] = [
    {
      titulo: 'Meus dados',
      sub: 'quem você é e como atende',
      itens: [
        {
          to: '/configuracoes/profissional',
          icone: BadgeCheck,
          titulo: 'Dados profissionais',
          texto: 'Nome, CRP, Pix, logo e assinatura dos documentos',
          busca: 'recibo cpf cnpj endereço foto',
          estado: estadoDe(dadosProntos),
        },
        {
          to: '/configuracoes/identidade',
          icone: Palette,
          titulo: 'Identidade da clínica',
          texto: 'A cor e o logo da clínica no app e nos documentos',
          busca: 'marca cores',
        },
        {
          to: '/configuracoes/agenda',
          icone: CalendarSync,
          titulo: 'Google Agenda e Outlook',
          texto: 'As sessões na agenda do celular e o link para agendar',
          busca: 'calendário agenda pública',
          estado: estadoDe(!!pronto?.agenda, 'Ligada', 'Desligada'),
        },
        {
          to: '/configuracoes/horarios',
          icone: Clock,
          titulo: 'Horários de atendimento',
          texto: 'Dias e horas em que você atende, pausas, folgas e férias',
          busca: 'feriado almoço',
        },
        {
          to: '/configuracoes/convenios',
          icone: Building2,
          titulo: 'Tipos de paciente e convênios',
          texto: 'Particular, convênio, plataforma: mensalidade e desconto de cada um',
          busca: 'plano de saúde valor',
        },
        {
          to: '/configuracoes/impostos',
          icone: Landmark,
          titulo: 'Impostos',
          texto:
            'Pessoa física (Carnê-Leão) ou empresa (Simples, Lucro Presumido): o jeito de calcular',
          busca: 'imposto de renda receita saúde nota fiscal',
        },
      ],
    },
    {
      titulo: 'Documentos',
      sub: 'o que você entrega e registra',
      itens: [
        {
          to: '/configuracoes/documentos',
          icone: FileText,
          titulo: 'Modelos de documento',
          texto: 'Recibo, declaração, contrato, termos de consentimento e modelos seus',
          busca: 'atestado laudo',
        },
        {
          to: '/configuracoes/rede',
          icone: Network,
          titulo: 'Rede de encaminhamento',
          texto: 'Psiquiatras, CAPS e outros contatos usados na carta de encaminhamento',
        },
        {
          to: '/configuracoes/formularios',
          icone: ClipboardList,
          titulo: 'Formulários',
          texto: 'Montar a anamnese, o histórico e formulários novos do seu jeito',
        },
        {
          to: '/configuracoes/questionarios',
          icone: ClipboardCheck,
          titulo: 'Questionários',
          texto: 'Escalas e inventários com pontuação: o Psixia soma e mostra o resultado',
          busca: 'phq gad escala inventário',
        },
        {
          to: '/configuracoes/tarefas',
          icone: BookOpen,
          titulo: 'Tarefas para casa',
          texto: 'Os textos das tarefas que o paciente responde entre as sessões',
          busca: 'de casa',
        },
        {
          to: '/configuracoes/transcricao',
          icone: Mic,
          titulo: 'Transcrição e IA',
          texto:
            'De quem é a voz transcrita e o modelo da evolução (CFP, SOAP, DAP, BIRP ou o seu)',
          busca: 'gravar áudio inteligência artificial',
        },
      ],
    },
    {
      titulo: 'Cópia de segurança e conta',
      sub: 'seus dados guardados e protegidos',
      itens: [
        {
          to: '/configuracoes/banco',
          icone: Database,
          titulo: 'Banco de dados',
          texto:
            'Backup, importar da versão antiga, planilhas, banco de exemplo e apagar o banco atual',
          busca: 'cópia de segurança restaurar exportar excel',
          estado: pronto
            ? pronto.backup
              ? { texto: `Backup em ${dataBr(pronto.backup.slice(0, 10))}`, tom: 'neutro' }
              : { texto: 'Sem backup', tom: 'falta' }
            : undefined,
        },
        {
          to: '/configuracoes/sincronizacao',
          icone: RefreshCw,
          titulo: 'Sincronização',
          texto: sincroniaLigada
            ? conflitos > 0
              ? `Ligada · ${conflitos} texto(s) em conflito`
              : 'Ligada: computador e celular com os mesmos dados'
            : 'Usar os mesmos dados no computador e no celular',
          busca: 'celular nuvem drive onedrive',
          estado: sync.situacao
            ? conflitos > 0
              ? { texto: 'Conflito', tom: 'falta' }
              : {
                  texto: sincroniaLigada ? 'Ligada' : 'Desligada',
                  tom: sincroniaLigada ? 'bom' : 'neutro',
                }
            : undefined,
        },
        ...(COBRANCA_LIGADA
          ? [
              {
                to: '/configuracoes/licenca',
                icone: KeyRound,
                titulo: 'Licença',
                texto: <TextoLicenca />,
                busca: 'pagamento assinatura plano',
              } satisfies Item,
            ]
          : []),
        {
          to: '/configuracoes/seguranca',
          icone: ShieldCheck,
          titulo: 'Segurança',
          texto: `Conta por onde o Psixia entra, a digital e o código do autenticador. O app se bloqueia sozinho depois de ${BLOQUEIO_MINUTOS} minutos sem uso.`,
          busca: 'senha bloqueio biometria',
          estado: { texto: `Bloqueia em ${BLOQUEIO_MINUTOS} min`, tom: 'neutro' },
        },
        {
          to: '/configuracoes/lgpd',
          icone: Scale,
          titulo: 'Prontuário e LGPD',
          texto: 'Guarda de 5 anos, aviso de privacidade e destino dos arquivos',
          busca: 'privacidade',
        },
        {
          to: '/configuracoes/sair',
          icone: MonitorX,
          titulo: 'Sair e apagar o Psixia deste aparelho',
          texto: 'Só em computador emprestado. Seus pacientes continuam guardados na sua conta.',
          perigo: true,
        },
      ],
    },
    {
      titulo: 'Avançado',
      sub: 'aparência, ajuda e o que foi apagado',
      itens: [
        {
          to: '/configuracoes/palavras',
          icone: TextSearch,
          titulo: 'Palavras ignoradas',
          texto: 'As que não contam nas palavras mais frequentes do painel',
        },
        {
          to: '/configuracoes/ajuda',
          icone: LifeBuoy,
          titulo: 'Ajuda e suporte',
          texto: 'Dúvidas comuns e como pedir ajuda sem mandar dado de paciente',
          busca: 'dúvida contato',
        },
        {
          to: '/configuracoes/lixeira',
          icone: Trash2,
          titulo: 'Lixeira',
          texto: 'Pacientes, sessões e anexos apagados, para restaurar ou apagar de vez',
          busca: 'apagado recuperar',
        },
      ],
    },
  ];

  const termo = semAcento(busca.trim());
  const acha = (i: Item) =>
    !termo ||
    semAcento(
      `${i.titulo} ${typeof i.texto === 'string' ? i.texto : ''} ${i.busca ?? ''}`,
    ).includes(termo);
  const achaAparencia = !termo || 'aparencia tema claro escuro automatico'.includes(termo);
  const algum = grupos.some((g) => g.itens.some(acha)) || achaAparencia;

  // "Deixe o app pronto": o que falta ligar, com o atalho de cada coisa.
  const passos = pronto
    ? [
        {
          nome: 'Seu nome e o CRP',
          ok: dadosProntos,
          to: '/configuracoes/profissional',
          acao: 'Preencher',
        },
        {
          nome: 'Chave Pix para receber',
          ok: pronto.pix,
          to: '/configuracoes/profissional',
          acao: 'Preencher',
        },
        {
          nome: 'Sessões na agenda do celular',
          ok: pronto.agenda,
          to: '/configuracoes/agenda',
          acao: 'Ligar',
        },
        {
          nome: 'Os mesmos dados no computador e no celular',
          ok: sincroniaLigada,
          to: '/configuracoes/sincronizacao',
          acao: 'Ligar',
        },
        {
          nome: 'Primeira cópia de segurança',
          ok: !!pronto.backup,
          to: '/configuracoes/banco',
          acao: 'Fazer',
        },
      ]
    : [];
  const feitos = passos.filter((p) => p.ok).length;
  const primeiroAberto = passos.find((p) => !p.ok);
  const iniciais = (() => {
    const partes = nome
      .split(/\s+/)
      .filter((p, i) => p && !(i === 0 && /^(dra?|psic[oó]?|prof[ae]?|sra?)\.?$/i.test(p)));
    return `${partes[0]?.[0] ?? ''}${partes.length > 1 ? (partes.at(-1)?.[0] ?? '') : ''}`.toUpperCase();
  })();

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3 pb-4 lg:px-6">
        <h1 className="titulo-tela m-0">Configurações</h1>
        <Botao onClick={() => void sair()}>
          <LogOut size={16} aria-hidden />
          Sair
        </Botao>
      </header>
      <div className="flex flex-col gap-6 px-4 pb-8 lg:px-6">
        <div
          data-tutorial="config-topo"
          className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"
        >
          {/* Quem está usando, num cartão escuro (como o da ficha do paciente). */}
          <section
            aria-label="Seu perfil"
            className="cartao-noite tema-noite flex flex-wrap items-center gap-4 rounded-[26px] p-5 md:p-6"
          >
            <span
              aria-hidden
              className="avatar-perfil flex size-16 shrink-0 items-center justify-center rounded-full text-xl font-bold md:size-[72px]"
            >
              {iniciais || <UserRound size={26} />}
            </span>
            <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1.5">
              <span className="titulo-tela titulo-secao break-words">
                {nome || 'Preencha os seus dados'}
              </span>
              <span className="text-sm break-words text-white/70">
                {[crp && `CRP ${crp}`, pronto?.profissional?.email].filter(Boolean).join(' · ') ||
                  'O nome e o CRP saem nos recibos e nos documentos.'}
              </span>
              <span className="flex flex-wrap gap-1.5 pt-1">
                <span className="pilula-noite">
                  Sincronização {sincroniaLigada ? 'ligada' : 'desligada'}
                </span>
                {pronto?.backup && (
                  <span className="pilula-noite">
                    Último backup em {dataBr(pronto.backup.slice(0, 10))}
                  </span>
                )}
              </span>
            </div>
            <Link to="/configuracoes/profissional" className="botao-noite cheio max-md:w-full">
              <Pencil size={15} aria-hidden />
              Editar meus dados
            </Link>
          </section>

          {passos.length > 0 && (
            <section
              aria-label="Deixe o app pronto"
              className="flex flex-col gap-3 rounded-[26px] border border-borda bg-superficie-elevada p-5 shadow-ui"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="m-0 font-titulo text-lg font-medium tracking-tight">
                  {feitos === passos.length ? 'O app está pronto' : 'Deixe o app pronto'}
                </h2>
                <span className="text-sm text-texto-suave tabular-nums">
                  {feitos} de {passos.length}
                </span>
              </div>
              <span
                role="progressbar"
                aria-label="Quanto já está pronto"
                aria-valuemin={0}
                aria-valuemax={passos.length}
                aria-valuenow={feitos}
                className="h-1.5 overflow-hidden rounded-full bg-superficie"
              >
                <span
                  className="barra-pronto block h-full rounded-full bg-grafico"
                  style={{ '--ate': `${(feitos / passos.length) * 100}%` } as CSSProperties}
                />
              </span>
              <ul className="m-0 flex list-none flex-col p-0">
                {passos.map((p) => (
                  <li
                    key={p.nome}
                    className="flex min-h-11 items-center gap-3 border-t border-borda-suave py-1.5 first:border-t-0"
                  >
                    <span
                      aria-hidden
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full ${
                        p.ok
                          ? 'bg-info-fundo text-primaria'
                          : 'border border-dashed border-texto-fraco'
                      }`}
                    >
                      {p.ok && <Check size={13} strokeWidth={3} />}
                    </span>
                    <span className={`min-w-0 flex-1 text-sm ${p.ok ? 'text-texto-suave' : ''}`}>
                      {p.nome}
                      <span className="sr-only">{p.ok ? ': pronto' : ': falta'}</span>
                    </span>
                    {!p.ok && (
                      <Link
                        to={p.to}
                        aria-label={`${p.acao}: ${p.nome}`}
                        className={`alvo-toque flex h-8 shrink-0 items-center rounded-full px-3.5 text-[13px] font-semibold no-underline transition-transform duration-200 ease-curva active:scale-[.96] ${
                          p === primeiroAberto
                            ? 'bg-primaria text-sobre-primaria'
                            : 'border border-borda text-texto'
                        }`}
                      >
                        {p.acao}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <CampoBusca
          rotulo="Procurar uma configuração"
          placeholder='Procurar uma configuração, como "recibo", "férias" ou "backup"'
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className="h-12"
        />
        {!algum && (
          <p role="status" className="m-0 text-sm text-texto-suave">
            Nenhuma configuração com "{busca.trim()}". Tente outra palavra.
          </p>
        )}

        {grupos.map((g) => {
          const itens = g.itens.filter(acha);
          const comAparencia = g.titulo === 'Avançado' && achaAparencia;
          if (itens.length === 0 && !comAparencia) return null;
          return (
            <Grupo key={g.titulo} titulo={g.titulo} sub={g.sub}>
              {comAparencia && (
                <CardSecao>
                  <Selo icone={SunMoon} />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <h3 className="m-0 flex items-center gap-1.5 text-[15px] font-semibold">
                      Aparência
                      <Info rotulo="Sobre a aparência">
                        Automático segue o tema do celular ou do computador.
                      </Info>
                    </h3>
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
                  </div>
                </CardSecao>
              )}
              {itens.map((i) => (
                <ItemConfig key={i.to} item={i} />
              ))}
            </Grupo>
          );
        })}
      </div>
    </>
  );
}

/** Um grupo de cards com o nome em cima e, ao lado, do que ele trata. */
function Grupo({ titulo, sub, children }: { titulo: string; sub: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-3">
      <h2 className="m-0 flex flex-wrap items-baseline gap-x-2.5 font-titulo text-lg font-medium tracking-tight">
        {titulo}
        <span className="font-sans text-[13px] font-normal tracking-normal text-texto-fraco">
          {sub}
        </span>
      </h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{children}</div>
    </section>
  );
}

/** O ícone de cada item, num quadradinho da cor da clínica. */
function Selo({ icone: Icone, perigo }: { icone: LucideIcon; perigo?: boolean | undefined }) {
  return (
    <span
      aria-hidden
      className={`flex size-10 shrink-0 items-center justify-center rounded-[12px] transition-transform duration-300 ease-curva group-hover:scale-105 ${
        perigo ? 'bg-perigo-fundo text-perigo' : 'bg-info-fundo text-primaria'
      }`}
    >
      <Icone size={18} />
    </span>
  );
}

const TOM_ESTADO: Record<Estado['tom'], string> = {
  bom: 'bg-info-fundo text-primaria',
  falta: 'bg-aviso-fundo text-aviso',
  neutro: 'bg-superficie text-texto-suave',
};

function ItemConfig({ item: i }: { item: Item }) {
  return (
    <Link
      to={i.to}
      className="cartao-config group flex min-h-[5.25rem] items-start gap-3.5 rounded-2xl border border-borda bg-superficie-elevada p-4 text-texto no-underline shadow-ui"
    >
      <Selo icone={i.icone} perigo={i.perigo} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="text-[15px] leading-snug font-semibold">{i.titulo}</span>
          {i.estado && (
            <span
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TOM_ESTADO[i.estado.tom]}`}
            >
              <span aria-hidden className="size-1.5 rounded-full bg-current" />
              {i.estado.texto}
            </span>
          )}
        </span>
        <span className="text-[13px] leading-snug text-texto-suave">{i.texto}</span>
      </span>
      <ChevronRight
        size={16}
        aria-hidden
        className="mt-1 hidden shrink-0 text-texto-fraco transition-transform duration-200 ease-curva group-hover:translate-x-0.5 group-hover:text-primaria sm:block"
      />
    </Link>
  );
}

/** Card de uma configuração que se resolve ali mesmo (tema). */
function CardSecao({ children }: { children: ReactNode }) {
  return (
    <section className="group flex items-start gap-3.5 rounded-2xl border border-borda bg-superficie-elevada p-4 shadow-ui">
      {children}
    </section>
  );
}

/** A linha do card Licença: teste até tal dia, paga até tal dia, vencida. */
function TextoLicenca() {
  const { licenca } = useLicenca();
  if (!licenca) return <>Aplicativo em testes</>;
  if (licencaVencida(Date.now(), licenca)) return <>Vencida: renove para criar registros novos</>;
  if (licenca.ate >= SEM_PRAZO) return <>{NOME_TIPO[licenca.tipo]}, sem prazo</>;
  return (
    <>
      {NOME_TIPO[licenca.tipo]} até {dataLonga(licenca.ate)}
    </>
  );
}
