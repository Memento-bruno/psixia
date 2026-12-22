// Ficha do paciente = a mesa de trabalho da psicóloga (redesign aprovado pelo Bruno em
// 2026-10-24). No alto, quem é a pessoa e os dados principais; as seções com ícones. Na seção
// Atendimento, que abre primeiro: o que relembrar antes de começar (último registro, plano,
// risco de abandono), a nova sessão no centro, como vem evoluindo ao lado e a linha do tempo da
// mais recente para a mais antiga. Cadastro, financeiro, anamnese e documentos ficam nas outras
// seções. No celular, tudo empilhado nessa mesma ordem.
import {
  dataBr,
  fazAniversario,
  formatarReais,
  hojeLocal,
  idade,
  linkWhatsApp,
  mensagemCobranca,
  type Presenca,
  resumoFinanceiro,
} from '@psixia/core';
import { Etiqueta, estiloBotao, Info } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  ArrowRight,
  Cake,
  Check,
  ChevronRight,
  Clock,
  MessageCircle,
  Minus,
  Pencil,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { ateHoje, type NivelRisco, riscoDeAbandono } from '../app/analises';
import { costumaVir, engajamento } from '../app/engajamento';
import { useFicha } from '../app/ficha';
import { textoDosRegistros } from '../app/ia';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { ResumoModelo } from '../banco/modelos';
import type { FichaPaciente } from '../banco/pacientes';
import { AntesDaSessao } from './AntesDaSessao';
import { AbaConvenio, temSecaoConvenio } from './AutorizacoesConvenio';
import { AbaCadastro } from './CadastroPaciente';
import { AbaConformidade, EtiquetaExclusao } from './ConformidadePaciente';
import { Carregando, dataComDia, IconeAlerta, NaoEncontrado, NOME_PRESENCA } from './comum';
import { AbaDocumentos } from './DocumentosPaciente';
import { BotaoMeetFicha } from './EntrarNoMeet';
import { AbaDeCasa } from './EnvelopePaciente';
import { FinanceiroPaciente } from './FinanceiroPaciente';
import { IANaFicha } from './IA';
import { LembrarNoWhatsApp, proximaMarcada } from './LembrarWhatsApp';
import { NovaSessaoNaFicha } from './NovaSessao';
import { AbaPlano, MetasResumidas, useMetas } from './PlanoMetas';
import { FormularioClinico } from './Prontuario';
import { AbaQuestionarios } from './QuestionariosPaciente';
import { AbaSessoes } from './SessoesPaciente';

type Secao =
  | 'atendimento'
  | 'sessoes'
  | 'plano'
  | 'financeiro'
  | 'anamnese'
  | 'historico'
  | 'outros'
  | 'questionarios'
  | 'documentos'
  | 'casa'
  | 'prontuario'
  | 'cadastro'
  // Grupo F (06/11): autorizações do convênio.
  | 'convenio';

const NOME_STATUS = { ativo: 'Ativo', inativo: 'Inativo', alta: 'Alta' } as const;
const MESES_CURTOS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];
const _MESES_LONGOS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** "Ana Beatriz Lima" → "AL". */
const iniciais = (nome: string) => {
  const p = nome.trim().split(/\s+/);
  return `${p[0]?.[0] ?? ''}${p.length > 1 ? (p.at(-1)?.[0] ?? '') : ''}`.toUpperCase();
};

const diasEntre = (de: string, ate: string) =>
  Math.round(
    (Date.UTC(+ate.slice(0, 4), +ate.slice(5, 7) - 1, +ate.slice(8, 10)) -
      Date.UTC(+de.slice(0, 4), +de.slice(5, 7) - 1, +de.slice(8, 10))) /
      86_400_000,
  );

/** "hoje", "ontem", "há 5 dias", "há 3 semanas", "há 2 meses", "há 1 ano". */
function haQuanto(data: string, hoje: string): string {
  const d = diasEntre(data, hoje);
  if (d <= 0) return 'hoje';
  if (d === 1) return 'ontem';
  if (d < 14) return `há ${d} dias`;
  if (d < 60) return `há ${Math.round(d / 7)} semanas`;
  if (d < 365) return `há ${Math.round(d / 30.4)} meses`;
  const anos = Math.floor(d / 365);
  return `há ${anos} ${anos === 1 ? 'ano' : 'anos'}`;
}

/** O que a ficha conta das sessões (que vêm da mais recente para a mais antiga). */
function contas(ficha: FichaPaciente, hoje: string) {
  const passadas = ficha.sessoes.filter((s) => s.data !== null && s.data <= hoje);
  return {
    passadas,
    primeira: passadas.at(-1),
    ultimoRegistro: passadas.find((s) => s.evolucao?.trim()),
    aReceber: resumoFinanceiro(ateHoje(ficha.sessoes, hoje)).aReceberCentavos,
  };
}

type Contas = ReturnType<typeof contas>;

const SECOES: readonly Secao[] = [
  'atendimento',
  'sessoes',
  'plano',
  'financeiro',
  'anamnese',
  'historico',
  'outros',
  'questionarios',
  'documentos',
  'casa',
  'prontuario',
  'cadastro',
  'convenio',
];

export function TelaFicha({
  id,
  secaoInicial,
  aplicar,
}: {
  id: string;
  /** Seção pedida no endereço (ex.: voltar de Configurações › Questionários). */
  secaoInicial?: string | undefined;
  /** Abre a seção Questionários já aplicando este questionário. */
  aplicar?: string | undefined;
}) {
  const { ficha, recarregar } = useFicha(id);
  const [secao, setSecao] = useState<Secao>(
    SECOES.find((s) => s === secaoInicial) ?? 'atendimento',
  );
  const outros = useOutrosFormularios();
  if (ficha === undefined) return <Carregando />;
  if (ficha === null) return <NaoEncontrado />;

  const hoje = hojeLocal();
  const c = contas(ficha, hoje);
  return (
    <div className="flex w-full flex-col gap-4 px-4 pt-4 pb-8 lg:px-6">
      <Link
        to="/pacientes"
        className="-ml-1 inline-flex h-8 w-fit items-center gap-0.5 rounded-ui pr-2 max-md:h-11 text-sm text-primaria no-underline hover:bg-superficie"
      >
        <ChevronRight size={18} aria-hidden className="rotate-180" />
        Pacientes
      </Link>
      <CabecalhoFicha
        ficha={ficha}
        contas={c}
        hoje={hoje}
        abrirCadastro={() => setSecao('cadastro')}
      />
      <Secoes<Secao>
        valor={secao}
        aoMudar={setSecao}
        opcoes={[
          { valor: 'atendimento', rotulo: 'Atendimento' },
          {
            valor: 'sessoes',
            rotulo: 'Sessões',
            contagem: ficha.sessoes.length,
          },
          { valor: 'plano', rotulo: 'Plano e metas' },
          { valor: 'financeiro', rotulo: 'Financeiro' },
          { valor: 'anamnese', rotulo: 'Anamnese' },
          { valor: 'historico', rotulo: 'Histórico' },
          ...(outros.length > 0 ? [{ valor: 'outros' as const, rotulo: 'Outros' }] : []),
          { valor: 'questionarios', rotulo: 'Questionários' },
          { valor: 'documentos', rotulo: 'Documentos' },
          { valor: 'casa', rotulo: 'De casa' },
          { valor: 'prontuario', rotulo: 'Prontuário' },
          ...(temSecaoConvenio(ficha) ? [{ valor: 'convenio' as const, rotulo: 'Convênio' }] : []),
          { valor: 'cadastro', rotulo: 'Cadastro' },
        ]}
      />
      {/* Cada aba entra com um movimento curto (layout novo, 22/12): a troca fica visível. */}
      <div
        key={secao}
        role="tabpanel"
        id={`painel-${secao}`}
        aria-labelledby={`aba-${secao}`}
        className="anim-aba"
      >
        {secao === 'atendimento' && (
          <Atendimento
            ficha={ficha}
            contas={c}
            hoje={hoje}
            abrir={setSecao}
            aoRegistrar={() => void recarregar()}
          />
        )}
        {secao === 'sessoes' && <AbaSessoes ficha={ficha} hoje={hoje} recarregar={recarregar} />}
        {secao === 'plano' && <AbaPlano ficha={ficha} editarPlano={() => setSecao('anamnese')} />}
        {secao === 'financeiro' && <FinanceiroPaciente ficha={ficha} recarregar={recarregar} />}
        {secao === 'anamnese' && (
          <FormularioClinico pacienteId={id} modelo="anamnese" aoSalvar={() => void recarregar()} />
        )}
        {secao === 'historico' && <FormularioClinico pacienteId={id} modelo="historico" />}
        {secao === 'outros' && <AbaOutros pacienteId={id} modelos={outros} />}
        {secao === 'questionarios' && <AbaQuestionarios ficha={ficha} aplicarInicial={aplicar} />}
        {secao === 'documentos' && <AbaDocumentos ficha={ficha} />}
        {secao === 'casa' && <AbaDeCasa ficha={ficha} aoMudarFicha={() => void recarregar()} />}
        {secao === 'prontuario' && <AbaConformidade ficha={ficha} />}
        {secao === 'cadastro' && <AbaCadastro ficha={ficha} recarregar={recarregar} />}
        {secao === 'convenio' && <AbaConvenio ficha={ficha} />}
      </div>
    </div>
  );
}

/** Quem é o paciente, os dados que mais se consultam e o que se faz com ele. */
function CabecalhoFicha({
  ficha,
  contas: c,
  hoje,
  abrirCadastro,
}: {
  ficha: FichaPaciente;
  contas: Contas;
  hoje: string;
  abrirCadastro: () => void;
}) {
  const { pacientes } = useSessao();
  const daLista = pacientes.find((p) => p.id === ficha.id);
  const anos =
    ficha.nascimento && ficha.nascimento_confirmado ? idade(ficha.nascimento, hoje) : null;
  const aniversario =
    ficha.nascimento_confirmado && ficha.nascimento && fazAniversario(ficha.nascimento, hoje);
  const cobranca = mensagemCobranca(ficha.nome, ficha.sessoes);
  const proxima = proximaMarcada(ficha.sessoes, hoje);
  const dados: [string, string | null][] = [
    ['Celular', ficha.celular],
    ['E-mail', ficha.email],
    ['Costuma vir', costumaVir(ficha.sessoes, hoje)],
    [
      'Emergência',
      [ficha.contato_nome, ficha.contato_telefone].filter(Boolean).join(' · ') || null,
    ],
    ['Profissão', ficha.profissao],
    [
      'Em terapia desde',
      c.primeira?.data
        ? `${MESES_CURTOS[Number(c.primeira.data.slice(5, 7)) - 1]}/${c.primeira.data.slice(0, 4)}`
        : null,
    ],
  ];
  return (
    // Layout novo (21/12): o cabeçalho é um cartão de noite azul nos dois temas; dentro dele os
    // botões e as etiquetas usam as cores do tema escuro (.tema-noite).
    <header
      data-tutorial="ficha-cabecalho"
      className="cartao-noite tema-noite flex flex-col gap-4 rounded-[26px] p-4 md:p-6"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <span
            aria-hidden
            className="avatar-perfil flex size-14 shrink-0 items-center justify-center rounded-full text-lg font-bold md:size-16"
          >
            {iniciais(ficha.nome)}
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="titulo-tela titulo-interno m-0 break-words">{ficha.nome}</h1>
            <p className="m-0 text-[13px] text-texto-suave tabular-nums">
              {[ficha.codigo, NOME_STATUS[ficha.status], anos !== null ? `${anos} anos` : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {c.aReceber > 0 ? (
            <Etiqueta tom="perigo" titulo="Tem sessão a receber">
              Devendo {formatarReais(c.aReceber)}
            </Etiqueta>
          ) : (
            <Etiqueta tom="sucesso">Em dia</Etiqueta>
          )}
          {aniversario && (
            <Etiqueta tom="aviso" titulo="Faz aniversário hoje">
              <Cake size={13} aria-hidden />
              Aniversário hoje
            </Etiqueta>
          )}
          <EtiquetaExclusao pacienteId={ficha.id} />
          {daLista?.alertas.map((a) => (
            <Etiqueta key={a.campoId} tom="info">
              <IconeAlerta alerta={a.alerta} />
              {a.rotulo}
            </Etiqueta>
          ))}
          <BotaoMeetFicha pacienteId={ficha.id} />
          {ficha.celular_e164 && (
            <a
              href={linkWhatsApp(ficha.celular_e164)}
              target="_blank"
              rel="noreferrer"
              className={estiloBotao({ tamanho: 'medio' })}
            >
              <MessageCircle size={16} aria-hidden />
              WhatsApp
            </a>
          )}
          {(proxima || ficha.status === 'ativo') && (
            <LembrarNoWhatsApp
              paciente={{ id: ficha.id, nome: ficha.nome, celular: ficha.celular_e164 }}
              sessao={proxima}
            />
          )}
          {ficha.celular_e164 && cobranca && (
            <a
              href={linkWhatsApp(ficha.celular_e164, cobranca)}
              target="_blank"
              rel="noreferrer"
              className={estiloBotao({ variante: 'perigo', tamanho: 'medio' })}
            >
              <MessageCircle size={16} aria-hidden />
              Cobrar
            </a>
          )}
          <Link
            to="/pacientes/$id/editar"
            params={{ id: ficha.id }}
            aria-label="Editar cadastro"
            title="Editar cadastro"
            className={estiloBotao({ tamanho: 'medio' })}
          >
            <Pencil size={16} aria-hidden />
          </Link>
        </div>
      </div>
      <dl
        aria-label="Dados principais"
        className="m-0 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-white/10 pt-4 sm:grid-cols-3 lg:grid-cols-[repeat(6,minmax(0,1fr))_auto]"
      >
        {dados.map(([rotulo, valor]) => (
          <div key={rotulo} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-texto-suave">{rotulo}</dt>
            <dd className="m-0 truncate text-sm font-semibold" title={valor ?? undefined}>
              {valor ?? <span className="font-normal text-texto-fraco">–</span>}
            </dd>
          </div>
        ))}
        <button
          type="button"
          onClick={abrirCadastro}
          className="alvo-toque col-span-2 w-fit self-end text-sm font-semibold text-primaria sm:col-span-3 lg:col-span-1 lg:justify-self-end"
        >
          Ver cadastro completo
        </button>
      </dl>
    </header>
  );
}

/** As seções da ficha, em pílulas: no celular quebram em linhas, sem rolar de lado. */
function Secoes<T extends string>({
  valor,
  aoMudar,
  opcoes,
}: {
  valor: T;
  aoMudar: (v: T) => void;
  opcoes: { valor: T; rotulo: string; contagem?: number }[];
}) {
  function teclas(e: React.KeyboardEvent, i: number) {
    const passo = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const proxima = opcoes[(i + passo + opcoes.length) % opcoes.length];
    if (!proxima) return;
    aoMudar(proxima.valor);
    document.getElementById(`aba-${proxima.valor}`)?.focus();
  }
  return (
    <div role="tablist" aria-label="Seções da ficha" className="flex flex-wrap gap-1.5">
      {opcoes.map((o, i) => {
        const ativa = o.valor === valor;
        return (
          <button
            key={o.valor}
            id={`aba-${o.valor}`}
            type="button"
            role="tab"
            aria-selected={ativa}
            aria-controls={`painel-${o.valor}`}
            tabIndex={ativa ? 0 : -1}
            onClick={() => aoMudar(o.valor)}
            onKeyDown={(e) => teclas(e, i)}
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] whitespace-nowrap transition-[color,background-color,border-color,transform] duration-200 ease-curva active:scale-[.96] ${
              ativa
                ? 'bg-primaria font-semibold text-sobre-primaria'
                : 'border border-borda bg-superficie-elevada font-medium text-texto-suave hover:border-texto/30 hover:text-texto'
            }`}
          >
            {o.rotulo}
            {o.contagem !== undefined && (
              <span className="text-xs font-normal tabular-nums opacity-65">{o.contagem}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Cartão da seção Atendimento: todos com o mesmo título, espaço e cantos. */
function Cartao({
  titulo,
  cor,
  acao,
  info,
  className = '',
  children,
}: {
  titulo: string;
  /** Classe de fundo da bolinha ao lado do título. */
  cor: string;
  acao?: ReactNode;
  /** Explicação do cartão, no ⓘ ao lado do título. */
  info?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className={`flex min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 shadow-ui md:p-5 lg:col-span-3 ${className}`}
    >
      <header className="flex min-h-7 items-center gap-2">
        <span aria-hidden className={`size-2 shrink-0 rounded-full ${cor}`} />
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <h2 className="m-0 min-w-0 text-[15px] font-bold">{titulo}</h2>
          {info && <Info rotulo={`Sobre: ${titulo}`}>{info}</Info>}
        </div>
        {acao}
      </header>
      {children}
    </section>
  );
}

/** Texto longo com "ver tudo": não deixa um cartão crescer mais que os vizinhos. */
function TextoRecolhido({ texto }: { texto: string }) {
  const [aberto, setAberto] = useState(false);
  const longo = texto.length > 320 || texto.split('\n').length > 6;
  return (
    <div className="flex flex-1 flex-col gap-1">
      <p
        className={`m-0 text-sm leading-relaxed break-words whitespace-pre-wrap ${aberto ? '' : 'line-clamp-6'}`}
      >
        {texto}
      </p>
      {longo && (
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          className="w-fit text-xs font-medium text-primaria"
        >
          {aberto ? 'Mostrar menos' : 'Ver tudo'}
        </button>
      )}
    </div>
  );
}

/** A seção que abre primeiro: relembrar, registrar, acompanhar a evolução e a jornada. */
function Atendimento({
  ficha,
  contas: c,
  hoje,
  abrir,
  aoRegistrar,
}: {
  ficha: FichaPaciente;
  contas: Contas;
  hoje: string;
  abrir: (s: Secao) => void;
  aoRegistrar: () => void;
}) {
  return (
    // Layout novo (21/12): faixas da mesma altura. Quatro cartões no alto (dois por linha na tela
    // média), a nova sessão com a evolução ao lado e a linha do tempo de ponta a ponta.
    <div className="faixas-da-ficha grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-6 xl:grid-cols-12">
      <AntesDaSessao
        pacienteId={ficha.id}
        ficha={ficha}
        empilhado
        className="shadow-ui lg:col-span-3"
      />
      <UltimoRegistro ficha={ficha} contas={c} hoje={hoje} />
      <Plano ficha={ficha} contas={c} abrir={abrir} />
      <RiscoDoPaciente ficha={ficha} hoje={hoje} />
      <NovaSessaoNaFicha key={ficha.id} ficha={ficha} aoRegistrar={aoRegistrar} />
      <Evolucao ficha={ficha} hoje={hoje} />
      <LinhaDoTempo contas={c} pacienteId={ficha.id} abrir={abrir} />
    </div>
  );
}

function UltimoRegistro({
  ficha,
  contas: c,
  hoje,
}: {
  ficha: FichaPaciente;
  contas: Contas;
  hoje: string;
}) {
  const r = c.ultimoRegistro;
  return (
    <Cartao
      titulo="Último registro"
      cor="bg-primaria"
      acao={
        r?.data && (
          <span className="text-xs text-texto-suave tabular-nums">
            {dataBr(r.data).slice(0, 5)} · {haQuanto(r.data, hoje)}
          </span>
        )
      }
    >
      {r ? (
        <>
          <TextoRecolhido texto={r.evolucao?.trim() ?? ''} />
          <Link
            to="/pacientes/$id/sessoes/$sessao"
            params={{ id: ficha.id, sessao: r.id }}
            className="w-fit text-sm font-semibold text-primaria no-underline"
          >
            Ler o registro inteiro
          </Link>
        </>
      ) : (
        <p className="m-0 flex-1 text-sm text-texto-suave">
          Nenhuma sessão com registro escrito ainda.
        </p>
      )}
    </Cartao>
  );
}

function Plano({
  ficha,
  contas: c,
  abrir,
}: {
  ficha: FichaPaciente;
  contas: Contas;
  abrir: (s: Secao) => void;
}) {
  const { metas } = useMetas(ficha.id, ficha.sessoes);
  return (
    <Cartao
      titulo="Plano terapêutico"
      cor="bg-sucesso"
      acao={
        <button
          type="button"
          onClick={() => abrir('anamnese')}
          className="alvo-toque text-sm font-semibold text-primaria"
        >
          {ficha.planoTerapeutico ? 'Editar' : 'Escrever'}
        </button>
      }
    >
      {ficha.planoTerapeutico ? (
        <>
          <TextoRecolhido texto={ficha.planoTerapeutico} />
          {c.ultimoRegistro && (
            <IANaFicha
              tarefa="plano"
              rotulo="Revisar o plano com IA"
              entrada={`Plano terapêutico atual:\n${ficha.planoTerapeutico}\n\nRegistros recentes:\n${textoDosRegistros(ficha.sessoes, 4)}`}
            />
          )}
        </>
      ) : (
        <p className="m-0 flex-1 text-sm text-texto-suave">
          Ainda sem plano. Ele fica na anamnese e aparece aqui.
        </p>
      )}
      {metas && <MetasResumidas metas={metas} abrir={() => abrir('plano')} />}
    </Cartao>
  );
}

const NIVEL: Record<NivelRisco, { nome: string; tom: 'perigo' | 'aviso' | 'info' }> = {
  saiu: { nome: 'Parou de vir', tom: 'perigo' },
  alto: { nome: 'Alto', tom: 'perigo' },
  medio: { nome: 'Médio', tom: 'aviso' },
  baixo: { nome: 'Baixo', tom: 'info' },
};

/** O risco de abandono deste paciente, com a mesma regra do Início. */
function RiscoDoPaciente({ ficha, hoje }: { ficha: FichaPaciente; hoje: string }) {
  const { pacientes } = useSessao();
  const daLista = pacientes.find((p) => p.id === ficha.id);
  const risco = daLista ? riscoDeAbandono([daLista], hoje)[0] : undefined;
  const nivel = risco ? NIVEL[risco.nivel] : null;
  return (
    <Cartao
      titulo="Risco de abandono"
      info="A mesma regra do Início: ritmo de vinda, faltas seguidas e conta antiga em aberto."
      cor={nivel?.tom === 'perigo' ? 'bg-perigo' : nivel ? 'bg-aviso' : 'bg-sucesso'}
      acao={
        ficha.status !== 'ativo' ? (
          <Etiqueta tom="info">{NOME_STATUS[ficha.status]}</Etiqueta>
        ) : nivel ? (
          <Etiqueta tom={nivel.tom}>{nivel.nome}</Etiqueta>
        ) : (
          <Etiqueta tom="sucesso">Sem risco</Etiqueta>
        )
      }
    >
      {ficha.status !== 'ativo' ? (
        <p className="m-0 flex-1 text-sm text-texto-suave">
          Paciente fora de terapia ({NOME_STATUS[ficha.status].toLowerCase()}): não entra na conta.
        </p>
      ) : risco ? (
        <ul className="m-0 flex flex-1 flex-col gap-1 pl-5 text-sm leading-relaxed">
          {risco.sinais.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : (
        <p className="m-0 flex-1 text-sm text-texto-suave">
          Nenhum sinal: vem no ritmo de sempre, sem faltas seguidas nem conta antiga em aberto.
        </p>
      )}
    </Cartao>
  );
}

const COR_PRESENCA: Record<Presenca, string> = {
  presente: 'bg-sucesso',
  falta: 'bg-perigo',
  falta_justificada: 'bg-aviso',
};

/** Como vem evoluindo: o engajamento, as últimas 12 sessões e os temas que se repetem. */
function Evolucao({ ficha, hoje }: { ficha: FichaPaciente; hoje: string }) {
  const e = engajamento(ficha.sessoes, hoje);
  const [temas, setTemas] = useState<string[]>();
  const quantas = ficha.sessoes.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: recontar quando entra ou sai sessão.
  useEffect(() => {
    pedir('palavrasFrequentes', { pacienteId: ficha.id })
      .then((p) => setTemas(p.slice(0, 6).map((x) => x.palavra)))
      .catch(() => setTemas([]));
  }, [ficha.id, quantas]);
  const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);
  const numeros: [string, string][] = [
    [pct(e.presenca), 'presença'],
    [e.frequencia ?? '–', 'frequência'],
    [String(e.total), e.total === 1 ? 'sessão no total' : 'sessões no total'],
    [String(e.maiorSequencia), 'seguidas sem faltar (recorde)'],
    [String(e.faltasRecentes), 'faltas nos últimos 3 meses'],
    [pct(e.pagamentosEmDia), 'pagamentos em dia'],
  ];
  return (
    <Cartao titulo="Como vem evoluindo" cor="bg-primaria" className="lg:col-span-6 xl:col-span-4">
      <dl className="m-0 grid grid-cols-2 gap-2.5">
        {numeros.map(([valor, rotulo]) => (
          <div
            key={rotulo}
            className="flex min-w-0 flex-col-reverse rounded-xl bg-superficie px-3 py-2.5"
          >
            <dt className="text-xs text-texto-suave">{rotulo}</dt>
            <dd className="m-0 truncate text-lg leading-tight font-bold tabular-nums">{valor}</dd>
          </div>
        ))}
      </dl>
      {e.ultimas.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-xs text-texto-suave">
            <span>Últimas {e.ultimas.length} sessões</span>
            <span className="inline-flex items-center gap-1">
              mais recente <ArrowRight size={12} aria-hidden />
            </span>
          </div>
          <ol aria-label="Presença nas últimas sessões" className="m-0 flex list-none gap-1 p-0">
            {e.ultimas.map((p, i) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: posição fixa na faixa
                key={i}
                title={p ? NOME_PRESENCA[p] : 'Presença não marcada'}
                aria-label={p ? NOME_PRESENCA[p] : 'Presença não marcada'}
                className={`h-6 flex-1 rounded-[5px] ${p ? COR_PRESENCA[p] : 'bg-borda'}`}
              />
            ))}
          </ol>
          <p className="m-0 flex flex-wrap gap-x-3 text-[11px] text-texto-suave">
            <span className="flex items-center gap-1">
              <span aria-hidden className="size-2 rounded-sm bg-sucesso" />
              veio
            </span>
            <span className="flex items-center gap-1">
              <span aria-hidden className="size-2 rounded-sm bg-perigo" />
              faltou
            </span>
            <span className="flex items-center gap-1">
              <span aria-hidden className="size-2 rounded-sm bg-aviso" />
              justificou
            </span>
          </p>
        </div>
      )}
      {temas && temas.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-texto-suave">Temas que se repetem nos registros</span>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {temas.map((t) => (
              <li key={t} className="rounded-full bg-superficie px-2.5 py-1 text-xs">
                {t}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Cartao>
  );
}

/** A jornada: as sessões na horizontal, da mais recente para a mais antiga. */
function LinhaDoTempo({
  contas: c,
  pacienteId,
  abrir,
}: {
  contas: Contas;
  pacienteId: string;
  abrir: (s: Secao) => void;
}) {
  const mostradas = c.passadas.slice(0, 12);
  return (
    <section
      aria-label="Linha do tempo"
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 shadow-ui md:col-span-2 md:p-5 lg:col-span-6 xl:col-span-12"
    >
      <header className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="m-0 text-[15px] font-bold">Linha do tempo</h2>
        <span className="hidden flex-1 text-xs text-texto-suave sm:inline">
          {c.passadas.length} {c.passadas.length === 1 ? 'sessão' : 'sessões'} · da mais recente
          para a mais antiga
        </span>
        <button
          type="button"
          onClick={() => abrir('sessoes')}
          className="alvo-toque ml-auto text-sm font-semibold text-primaria"
        >
          Ver todas
        </button>
      </header>
      {mostradas.length === 0 ? (
        <p className="m-0 text-sm text-texto-suave">
          Nenhuma sessão ainda. Registre a primeira em “Nova sessão”, acima.
        </p>
      ) : (
        // No celular a linha do tempo desce com a tela (pedido do Bruno, 31/10: nada de deslizar
        // para o lado); do tablet para cima, corre para o lado.
        <div className="relative pb-1 md:-mx-5 md:overflow-x-auto md:px-5">
          <ol className="relative m-0 flex list-none flex-col gap-3 p-0 md:flex-row">
            <span
              aria-hidden
              className="absolute top-4 bottom-4 left-[15px] w-0.5 bg-borda md:right-0 md:bottom-auto md:left-0 md:h-0.5 md:w-auto"
            />
            {mostradas.map((s, i) => {
              const p = s.presenca ? ICONE_PRESENCA[s.presenca] : null;
              const Icone = p?.icone ?? Clock;
              return (
                <li
                  key={s.id}
                  className="relative flex gap-3 md:w-48 md:shrink-0 md:flex-col md:gap-2"
                >
                  <span
                    aria-hidden
                    className={`flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-superficie-elevada ${p?.classe ?? 'bg-info-fundo text-primaria'}`}
                  >
                    <Icone size={15} strokeWidth={2.4} />
                  </span>
                  <Link
                    to="/pacientes/$id/sessoes/$sessao"
                    params={{ id: pacienteId, sessao: s.id }}
                    className={`flex flex-1 flex-col gap-0.5 rounded-xl border px-3 py-2.5 text-texto no-underline hover:border-primaria/40 ${i === 0 ? 'border-primaria/30 bg-info-fundo/60' : 'border-borda-suave bg-superficie'}`}
                  >
                    <span className="text-sm font-semibold tabular-nums">
                      {s.data ? dataComDia(s.data) : 'Sem data'}
                    </span>
                    <span className="text-xs text-texto-suave">
                      {s.presenca ? NOME_PRESENCA[s.presenca] : 'Presença não marcada'}
                    </span>
                    {s.evolucao?.trim() ? (
                      <span className="line-clamp-3 text-xs leading-relaxed">
                        {s.evolucao.trim()}
                      </span>
                    ) : (
                      <span className="text-xs text-texto-fraco italic">Sem registro escrito</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}

/** Formulários criados pela psicóloga (além da anamnese e do histórico), sem os arquivados. */
function useOutrosFormularios(): ResumoModelo[] {
  const [modelos, setModelos] = useState<ResumoModelo[]>([]);
  useEffect(() => {
    pedir('listarModelos', {}).then((m) => setModelos(m.filter((x) => !x.padrao && !x.arquivado)));
  }, []);
  return modelos;
}

function AbaOutros({ pacienteId, modelos }: { pacienteId: string; modelos: ResumoModelo[] }) {
  const [escolhido, setEscolhido] = useState(modelos[0]?.id ?? '');
  const atual = modelos.find((m) => m.id === escolhido) ?? modelos[0];
  if (!atual) return null;
  return (
    <div className="flex flex-col gap-3">
      {modelos.length > 1 && (
        <div className="max-w-sm">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Formulário
            <select
              value={atual.id}
              onChange={(e) => setEscolhido(e.target.value)}
              className="h-11 rounded-ui border border-transparent bg-superficie px-3 text-[15px] text-texto outline-none focus:border-primaria"
            >
              {modelos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {modelos.length === 1 && <h2 className="m-0 text-base font-semibold">{atual.nome}</h2>}
      <FormularioClinico key={atual.id} pacienteId={pacienteId} modelo={atual.id} />
    </div>
  );
}

const ICONE_PRESENCA = {
  presente: { icone: Check, classe: 'bg-sucesso-fundo text-sucesso' },
  falta: { icone: X, classe: 'bg-perigo-fundo text-perigo' },
  falta_justificada: { icone: Minus, classe: 'bg-superficie text-texto-suave' },
} as const;
