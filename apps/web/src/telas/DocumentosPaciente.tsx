// A aba Documentos da ficha (redesenho de 25/10): em cima, o que dá para emitir (recibo,
// declaração, relatório do prontuário, os documentos da Resolução CFP 06/2019, contrato e termos,
// carta de encaminhamento e os modelos da psicóloga); embaixo, tudo o que já saiu para o paciente,
// com o número, um botão para baixar o mesmo PDF de novo e o registro de cada um (finalidade,
// destinatário, entrega, devolutiva e o PDF assinado anexado; grupo C, 06/11/2026).
import { dataBr, formatarReais, hojeLocal } from '@psixia/core';
import {
  Botao,
  CampoArea,
  CampoEscolha,
  CampoTexto,
  Etiqueta,
  estiloBotao,
  Info,
  Segmentado,
} from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  CalendarCheck,
  ChevronDown,
  ClipboardList,
  Download,
  ExternalLink,
  FilePen,
  FilePlus2,
  FileSignature,
  FileText,
  GraduationCap,
  type LucideIcon,
  Receipt,
  Scale,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ModeloDocumento } from '../banco/modelosDocumento';
import type { FichaPaciente } from '../banco/pacientes';
import type { DocumentoEmitido, FormaEntrega } from '../banco/profissional';
import type { ContatoRede } from '../banco/rede';
import type { SessaoCompleta } from '../banco/sessoes';
import { ESPECIES, ESPECIES_CFP } from '../documentos/cfp';
import {
  baixarAssinado,
  baixarDeNovo,
  emitirDocumento,
  emitirDoModelo,
  emitirPronto,
  entregar,
  FaltaProfissional,
} from '../documentos/emitir';
import { extrasDo, MODELOS_PRONTOS, type TipoPronto } from '../documentos/prontos';
import { camposDoContato } from '../documentos/rede';
import { dataComDia } from './comum';
import { RelatorioPdf } from './Prontuario';

type Escolha =
  | { tipo: 'recibo' }
  | { tipo: 'declaracao' }
  | { tipo: 'relatorio' }
  | { tipo: 'cfp' }
  | { tipo: 'termos' }
  | { tipo: 'encaminhamento' }
  | ModeloEscolhido;
type ModeloEscolhido = { tipo: 'modelo'; modelo: ModeloDocumento };

type Resultado =
  | { gerando: true }
  | { numero: string; arquivo: File; assinar?: true }
  | { erro: string; semProfissional: boolean };

const ICONE_TIPO: Record<string, LucideIcon> = {
  recibo: Receipt,
  declaracao: CalendarCheck,
  relatorio: ClipboardList,
  contrato: FileSignature,
  consentimento_online: FileSignature,
  consentimento_menor: FileSignature,
  consentimento_transcricao: FileSignature,
  encaminhamento: Send,
};
const iconeDo = (tipo: string) =>
  tipo.startsWith('cfp_') ? Scale : (ICONE_TIPO[tipo] ?? FileText);

/** Contrato e termos: os prontos que o paciente assina. */
const TERMOS: TipoPronto[] = [
  'contrato',
  'consentimento_online',
  'consentimento_menor',
  'consentimento_transcricao',
];

const chave = (e: Escolha) => (e.tipo === 'modelo' ? e.modelo.id : e.tipo);

export function AbaDocumentos({ ficha }: { ficha: FichaPaciente }) {
  const [modelos, setModelos] = useState<ModeloDocumento[]>([]);
  const [emitidos, setEmitidos] = useState<DocumentoEmitido[]>();
  const [escolha, setEscolha] = useState<Escolha>();
  const [resultado, setResultado] = useState<Resultado>();

  const recarregar = useCallback(async () => {
    setEmitidos(await pedir('listarDocumentosEmitidos', { pacienteId: ficha.id }));
  }, [ficha.id]);

  useEffect(() => {
    pedir('listarModelosDocumento', {}).then((ms) =>
      setModelos(ms.filter((m) => m.tipo === 'documento' && !m.arquivado)),
    );
    void recarregar();
  }, [recarregar]);

  async function gerar(fazer: () => Promise<{ numero: string; arquivo: File }>, assinar = false) {
    setResultado({ gerando: true });
    try {
      setResultado({ ...(await fazer()), ...(assinar ? { assinar: true as const } : {}) });
      await recarregar();
    } catch (e) {
      setResultado({ erro: (e as Error).message, semProfissional: e instanceof FaltaProfissional });
    }
  }

  function escolher(e: Escolha) {
    setEscolha(e);
    setResultado(undefined);
    // O modelo da psicóloga não precisa de mais nada: já sai.
    if (e.tipo === 'modelo') void gerar(() => emitirDoModelo(e.modelo.id, ficha));
  }

  const cartoes: { escolha: Escolha; nome: string; sobre: string; icone: LucideIcon }[] = [
    { escolha: { tipo: 'recibo' }, nome: 'Recibo', sobre: 'Das sessões pagas', icone: Receipt },
    {
      escolha: { tipo: 'declaracao' },
      nome: 'Declaração de comparecimento',
      sobre: 'Das sessões em que veio',
      icone: CalendarCheck,
    },
    {
      escolha: { tipo: 'relatorio' },
      nome: 'Relatório do prontuário',
      sobre: 'Anamnese ou histórico em PDF',
      icone: ClipboardList,
    },
    {
      escolha: { tipo: 'cfp' },
      nome: 'Documento psicológico',
      sobre: 'Laudo, relatório, atestado… (CFP)',
      icone: Scale,
    },
    {
      escolha: { tipo: 'termos' },
      nome: 'Contrato e termos',
      sobre: 'Para o paciente assinar',
      icone: FileSignature,
    },
    {
      escolha: { tipo: 'encaminhamento' },
      nome: 'Carta de encaminhamento',
      sobre: 'Para alguém da sua rede',
      icone: Send,
    },
    ...modelos.map((m) => ({
      escolha: { tipo: 'modelo', modelo: m } as const,
      nome: m.nome,
      sobre: 'Modelo seu',
      icone: FileText,
    })),
  ];
  const aberto = escolha && cartoes.find((c) => chave(c.escolha) === chave(escolha));
  const ocupado = resultado !== undefined && 'gerando' in resultado;

  return (
    <div className="flex flex-col gap-4">
      <section
        aria-labelledby="emitir-titulo"
        className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5"
      >
        <h3 id="emitir-titulo" className="m-0 text-base font-semibold">
          Emitir um documento
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {cartoes.map((c) => {
            const ativo = escolha !== undefined && chave(c.escolha) === chave(escolha);
            return (
              <button
                key={chave(c.escolha)}
                type="button"
                aria-pressed={ativo}
                onClick={() => escolher(c.escolha)}
                disabled={ocupado}
                className={`flex items-center gap-3 rounded-xl p-3 text-left ${ativo ? 'border-2 border-primaria bg-info-fundo' : 'border border-borda hover:bg-superficie'}`}
              >
                <span
                  aria-hidden
                  className="flex size-9 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
                >
                  <c.icone size={18} />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-semibold">{c.nome}</span>
                  <span className="text-xs text-texto-suave">{c.sobre}</span>
                </span>
              </button>
            );
          })}
          <Link
            to="/configuracoes/documentos"
            className="flex items-center gap-3 rounded-xl border border-dashed border-borda p-3 text-texto no-underline hover:bg-superficie"
          >
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-ui bg-superficie text-texto-suave"
            >
              <FilePlus2 size={18} />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold">Novo modelo</span>
              <span className="text-xs text-texto-suave">Atestado, encaminhamento…</span>
            </span>
          </Link>
          <Link
            to="/pacientes/supervisao"
            search={{ paciente: ficha.id }}
            className="flex items-center gap-3 rounded-xl border border-borda p-3 text-texto no-underline hover:bg-superficie"
          >
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
            >
              <GraduationCap size={18} />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold">Pacote para supervisão</span>
              <span className="text-xs text-texto-suave">
                Sem nomes nem datas, em PDF ou cifrado
              </span>
            </span>
          </Link>
        </div>
        {escolha && aberto && (
          <section
            aria-label={aberto.nome}
            className="flex flex-col gap-3 rounded-xl border border-borda p-3 md:p-4"
          >
            {(escolha.tipo === 'recibo' || escolha.tipo === 'declaracao') && (
              <EscolherSessoes
                key={escolha.tipo}
                tipo={escolha.tipo}
                ficha={ficha}
                ocupado={ocupado}
                gerar={(sessoes) =>
                  void gerar(() =>
                    emitirDocumento(escolha.tipo as 'recibo' | 'declaracao', ficha, sessoes),
                  )
                }
              />
            )}
            {escolha.tipo === 'relatorio' && (
              <EscolherRelatorio ficha={ficha} aoEmitir={() => void recarregar()} />
            )}
            {escolha.tipo === 'cfp' && <EscolherCfp ficha={ficha} />}
            {escolha.tipo === 'termos' && (
              <EscolherTermo
                ficha={ficha}
                ocupado={ocupado}
                gerar={(tipo, extras) => void gerar(() => emitirPronto(tipo, ficha, extras), true)}
                limpar={() => setResultado(undefined)}
              />
            )}
            {escolha.tipo === 'encaminhamento' && (
              <Encaminhar
                ocupado={ocupado}
                gerar={(extras) =>
                  void gerar(() => emitirPronto('encaminhamento', ficha, extras), true)
                }
              />
            )}
            {escolha.tipo === 'modelo' && (
              <p className="m-0 text-sm text-texto-suave">
                {escolha.modelo.titulo} para {ficha.nome}, com a data de hoje.
              </p>
            )}
            <MostrarResultado resultado={resultado} />
          </section>
        )}
      </section>
      <Emitidos emitidos={emitidos} ficha={ficha} recarregar={() => void recarregar()} />
    </div>
  );
}

/** Recibo e declaração: escolher de quais sessões. Vem marcada a mais recente que serve. */
function EscolherSessoes({
  tipo,
  ficha,
  ocupado,
  gerar,
}: {
  tipo: 'recibo' | 'declaracao';
  ficha: FichaPaciente;
  ocupado: boolean;
  gerar: (sessoes: SessaoCompleta[]) => void;
}) {
  const servem = ficha.sessoes
    .filter((s) => s.data !== null)
    .filter((s) => (tipo === 'recibo' ? s.paga === true : s.presenca === 'presente'))
    .slice(0, 24);
  const [marcadas, setMarcadas] = useState<Set<string>>(
    () => new Set(servem[0] ? [servem[0].id] : []),
  );
  const nome = tipo === 'recibo' ? 'recibo' : 'declaração';

  if (servem.length === 0)
    return (
      <p className="m-0 text-sm text-texto-suave">
        {tipo === 'recibo'
          ? 'Nenhuma sessão paga ainda. Marque o pagamento na aba Financeiro.'
          : 'Nenhuma sessão com o paciente presente ainda.'}
      </p>
    );

  const alternar = (id: string) =>
    setMarcadas((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  return (
    <>
      <p className="m-0 text-sm text-texto-suave">
        Marque as sessões que entram {tipo === 'recibo' ? 'no recibo' : 'na declaração'}.
        {servem.length === 24 ? ' Aparecem as 24 mais recentes.' : ''}
      </p>
      <fieldset className="m-0 grid grid-cols-1 gap-1 border-0 p-0 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="sr-only">Sessões</legend>
        {servem.map((s) => (
          <label
            key={s.id}
            className="flex min-h-10 items-center gap-2 rounded-ui px-2 text-sm hover:bg-superficie"
          >
            <input type="checkbox" checked={marcadas.has(s.id)} onChange={() => alternar(s.id)} />
            <span className="flex-1">
              {s.data ? dataComDia(s.data) : ''}
              {s.hora_inicio ? ` · ${s.hora_inicio}` : ''}
            </span>
            {s.valor_centavos !== null && (
              <span className="text-texto-suave">{formatarReais(s.valor_centavos)}</span>
            )}
          </label>
        ))}
      </fieldset>
      <Botao
        variante="primaria"
        className="w-fit"
        disabled={ocupado || marcadas.size === 0}
        onClick={() => gerar(servem.filter((s) => marcadas.has(s.id)))}
      >
        <FileText size={16} aria-hidden />
        {ocupado ? 'Gerando…' : `Gerar ${nome}`}
        {marcadas.size > 1 ? ` (${marcadas.size} sessões)` : ''}
      </Botao>
    </>
  );
}

function EscolherRelatorio({ ficha, aoEmitir }: { ficha: FichaPaciente; aoEmitir: () => void }) {
  const [modelo, setModelo] = useState<'anamnese' | 'historico'>('anamnese');
  return (
    <>
      <Segmentado<'anamnese' | 'historico'>
        rotulo="Formulário"
        valor={modelo}
        aoMudar={setModelo}
        opcoes={[
          { valor: 'anamnese', rotulo: 'Anamnese' },
          { valor: 'historico', rotulo: 'Histórico médico' },
        ]}
      />
      <RelatorioPdf
        key={modelo}
        pacienteId={ficha.id}
        modelo={modelo}
        temSensivel
        mudouSemSalvar={false}
        aoEmitir={aoEmitir}
      />
    </>
  );
}

/** Os seis documentos da Resolução CFP 06/2019: cada um abre o assistente com a estrutura dele. */
function EscolherCfp({ ficha }: { ficha: FichaPaciente }) {
  return (
    <>
      <p className="m-0 flex items-center gap-1.5 text-sm text-texto-suave">
        Escolha o tipo. O assistente mostra as partes obrigatórias de cada um.
        <Info rotulo="Sobre os documentos psicológicos">
          A Resolução CFP nº 06/2019 define seis documentos, cada um com uma estrutura obrigatória.
          O Psixia confere os campos e algumas regras (a declaração não registra sintomas, o
          atestado é em texto corrido, o laudo e o parecer têm referências), numera as folhas e
          deixa o espaço da rubrica. A IA do aparelho pode rascunhar cada parte; você revisa tudo.
        </Info>
      </p>
      <ul
        aria-label="Documentos psicológicos"
        className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3"
      >
        {ESPECIES_CFP.map((e) => (
          <li key={e}>
            <Link
              to="/pacientes/$id/documentos/$especie"
              params={{ id: ficha.id, especie: e }}
              className="flex h-full flex-col gap-0.5 rounded-xl border border-borda p-3 text-texto no-underline hover:border-primaria hover:bg-superficie"
            >
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <FilePen size={16} aria-hidden className="text-primaria" />
                {ESPECIES[e].nome}
              </span>
              <span className="text-xs text-texto-suave">{ESPECIES[e].sobre}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Contrato e termos de consentimento: escolhe um, preenche o que falta e gera o PDF. */
function EscolherTermo({
  ficha,
  ocupado,
  gerar,
  limpar,
}: {
  ficha: FichaPaciente;
  ocupado: boolean;
  gerar: (tipo: TipoPronto, extras: Record<string, string>) => void;
  limpar: () => void;
}) {
  const [tipo, setTipo] = useState<TipoPronto>('contrato');
  const [extras, setExtras] = useState<Record<string, string>>({
    responsavel: ficha.contato_nome ?? '',
  });
  const campos = extrasDo(tipo);
  return (
    <>
      <CampoEscolha
        rotulo="Qual documento"
        value={tipo}
        onChange={(e) => {
          setTipo(e.target.value as TipoPronto);
          limpar();
        }}
        opcoes={TERMOS.map((t) => ({ valor: t, rotulo: MODELOS_PRONTOS[t].nome }))}
        className="sm:max-w-md"
      />
      <p className="m-0 text-sm text-texto-suave">
        {MODELOS_PRONTOS[tipo].sobre}. Sai com o seu texto, se você mudou o modelo em{' '}
        <Link to="/configuracoes/documentos/$id" params={{ id: tipo }} className="text-primaria">
          Modelos de documento
        </Link>
        ; senão, com o padrão do Psixia.
      </p>
      {campos.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {campos.map((c) => (
            <CampoTexto
              key={c.campo}
              rotulo={c.rotulo}
              ajuda="Se ficar em branco, sai uma linha para preencher à mão."
              value={extras[c.campo] ?? ''}
              onChange={(e) => setExtras({ ...extras, [c.campo]: e.target.value })}
            />
          ))}
        </div>
      )}
      <Botao
        variante="primaria"
        className="w-fit"
        disabled={ocupado}
        onClick={() => gerar(tipo, extras)}
      >
        <FileText size={16} aria-hidden />
        {ocupado ? 'Gerando…' : 'Gerar o PDF para assinar'}
      </Botao>
    </>
  );
}

/** Carta de encaminhamento: escolhe alguém da rede (ou escreve) e o motivo. */
function Encaminhar({
  ocupado,
  gerar,
}: {
  ocupado: boolean;
  gerar: (extras: Record<string, string>) => void;
}) {
  const [rede, setRede] = useState<ContatoRede[]>();
  const [contato, setContato] = useState('');
  const [extras, setExtras] = useState<Record<string, string>>({});
  useEffect(() => {
    pedir('listarRede', {}).then((r) => setRede(r.filter((c) => !c.arquivado)));
  }, []);
  if (!rede) return null;

  function escolherContato(id: string) {
    setContato(id);
    const c = rede?.find((x) => x.id === id);
    setExtras((atual) => ({
      motivo: atual.motivo ?? '',
      ...(c ? camposDoContato(c) : { destino: '', destino_categoria: '', destino_contato: '' }),
    }));
  }

  const mudar = (campo: string) => (e: { target: { value: string } }) =>
    setExtras({ ...extras, [campo]: e.target.value });

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <CampoEscolha
          rotulo="Para quem"
          value={contato}
          onChange={(e) => escolherContato(e.target.value)}
          opcoes={[
            { valor: '', rotulo: rede.length ? 'Escolha da sua rede…' : 'Sua rede está vazia' },
            ...rede.map((c) => ({ valor: c.id, rotulo: c.nome })),
          ]}
          className="min-w-0 flex-1 sm:max-w-md"
        />
        <Link
          to="/configuracoes/rede"
          className={estiloBotao({ variante: 'link', tamanho: 'medio' })}
        >
          Rede de encaminhamento
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CampoTexto
          rotulo="Nome do destino"
          value={extras.destino ?? ''}
          onChange={mudar('destino')}
        />
        <CampoTexto
          rotulo="Especialidade ou serviço"
          value={extras.destino_categoria ?? ''}
          onChange={mudar('destino_categoria')}
        />
        <CampoTexto
          rotulo="Contato do destino"
          value={extras.destino_contato ?? ''}
          onChange={mudar('destino_contato')}
          className="sm:col-span-2"
        />
      </div>
      <CampoArea
        rotulo="Motivo do encaminhamento"
        ajuda="Só o necessário para o outro profissional, com a autorização do paciente (sigilo)."
        value={extras.motivo ?? ''}
        onChange={mudar('motivo')}
      />
      <Botao
        variante="primaria"
        className="w-fit"
        disabled={ocupado || !extras.destino?.trim()}
        onClick={() => gerar(extras)}
      >
        <Send size={16} aria-hidden />
        {ocupado ? 'Gerando…' : 'Gerar a carta'}
      </Botao>
    </>
  );
}

/** Como assinar grátis pelo gov.br e anexar o PDF assinado de volta. */
export function ComoAssinar() {
  return (
    <span className="inline-flex items-center gap-1">
      <a
        href="https://assinador.iti.br"
        target="_blank"
        rel="noopener noreferrer"
        className={estiloBotao({ variante: 'link', tamanho: 'medio' })}
      >
        <ExternalLink size={14} aria-hidden />
        Assinar no gov.br
      </a>
      <Info rotulo="Como assinar grátis pelo gov.br">
        1. Baixe o PDF. 2. Abra o assinador do gov.br (assinador.iti.br) e entre com a sua conta
        gov.br (nível prata ou ouro). 3. Envie o PDF, escolha onde vai a assinatura e assine; baixe
        o PDF assinado. 4. Se o paciente também assina, mande o arquivo para ele fazer o mesmo com a
        conta gov.br dele. 5. Volte aqui e, na lista de emitidos, toque em "Registro" e em "Anexar o
        PDF assinado". A assinatura do gov.br tem validade jurídica e é gratuita.
      </Info>
    </span>
  );
}

function MostrarResultado({ resultado }: { resultado: Resultado | undefined }) {
  if (!resultado) return null;
  if ('gerando' in resultado)
    return (
      <p className="m-0 text-xs text-texto-suave" role="status">
        Gerando… Na primeira vez o gerador de PDF leva alguns segundos para carregar.
      </p>
    );
  if ('erro' in resultado)
    return (
      <p className="m-0 text-sm text-perigo" role="alert">
        {resultado.erro}{' '}
        {resultado.semProfissional && (
          <Link to="/configuracoes/profissional" className="text-primaria">
            Preencher agora
          </Link>
        )}
      </p>
    );
  return (
    <div className="flex flex-wrap items-center gap-2" role="status">
      <span className="text-sm">Documento nº {resultado.numero} pronto.</span>
      <Botao variante="primaria" onClick={() => void entregar(resultado.arquivo)}>
        Abrir o PDF
      </Botao>
      {resultado.assinar && <ComoAssinar />}
    </div>
  );
}

function Emitidos({
  emitidos,
  ficha,
  recarregar,
}: {
  emitidos: DocumentoEmitido[] | undefined;
  ficha: FichaPaciente;
  recarregar: () => void;
}) {
  const [baixando, setBaixando] = useState<string>();
  const [aberto, setAberto] = useState<string>();
  const [erro, setErro] = useState<string>();

  async function baixar(d: DocumentoEmitido) {
    setBaixando(d.id);
    setErro(undefined);
    try {
      await entregar(await baixarDeNovo(d.id));
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setBaixando(undefined);
    }
  }

  return (
    <section
      aria-labelledby="emitidos-titulo"
      className="overflow-hidden rounded-2xl border border-borda bg-superficie-elevada"
    >
      <header className="flex items-baseline gap-2 px-4 pt-4 pb-2 md:px-5">
        <h3 id="emitidos-titulo" className="m-0 flex items-center gap-1.5 text-base font-semibold">
          Emitidos para o paciente
          <Info rotulo="Sobre o registro dos documentos">
            Todo documento emitido fica registrado aqui, no prontuário: data, tipo, finalidade e
            destinatário. Em "Registro" você anota a entrega (quando, a quem e como), a entrevista
            devolutiva (obrigatória no relatório e no laudo) e anexa o PDF assinado.
          </Info>
        </h3>
        {emitidos && emitidos.length > 0 && (
          <span className="text-sm text-texto-suave">{emitidos.length}</span>
        )}
      </header>
      {erro && (
        <p className="m-0 px-4 pb-2 text-sm text-perigo md:px-5" role="alert">
          {erro}
        </p>
      )}
      {emitidos === undefined ? null : emitidos.length === 0 ? (
        <p className="m-0 px-4 pb-4 text-sm text-texto-suave md:px-5">
          Nenhum documento emitido ainda. O que sair daqui em cima (ou do Financeiro) aparece aqui,
          com o número, para baixar de novo quando precisar.
        </p>
      ) : (
        <ul aria-label="Documentos emitidos" className="m-0 list-none p-0">
          {emitidos.map((d) => {
            const Icone = iconeDo(d.tipo);
            const expandido = aberto === d.id;
            const pendente = d.pedeDevolutiva && !d.devolutiva;
            return (
              <li
                key={d.id}
                className="flex flex-col gap-2 border-t border-borda px-4 py-3 md:px-5"
              >
                <div className="flex items-center gap-3">
                  <Icone size={18} aria-hidden className="shrink-0 text-texto-suave" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-4">
                    <span className="w-24 shrink-0 text-xs text-texto-suave tabular-nums md:text-sm">
                      {d.numero ? `Nº ${d.numero}` : 'Sem número'}
                    </span>
                    <span className="shrink-0 text-sm font-semibold md:w-56">{d.titulo}</span>
                    <span className="shrink-0 text-xs text-texto-suave md:w-24 md:text-sm">
                      {d.emitido_em ? dataBr(d.emitido_em.slice(0, 10)) : ''}
                    </span>
                    <span className="min-w-0 truncate text-xs text-texto-suave md:text-sm">
                      {d.detalhe}
                    </span>
                  </div>
                  {d.podeBaixar && (
                    <Botao
                      variante="fantasma"
                      disabled={baixando !== undefined}
                      onClick={() => void baixar(d)}
                      aria-label={`Baixar de novo ${d.titulo}${d.numero ? ` nº ${d.numero}` : ''}`}
                    >
                      <Download size={16} aria-hidden />
                      <span className="hidden md:inline">
                        {baixando === d.id ? 'Gerando…' : 'Baixar de novo'}
                      </span>
                    </Botao>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-[30px] text-xs text-texto-suave">
                  {d.finalidade && <span>Finalidade: {d.finalidade}</span>}
                  {d.destinatario && <span>Para: {d.destinatario}</span>}
                  {d.entrega ? (
                    <Etiqueta tom="sucesso">Entregue em {dataBr(d.entrega.em)}</Etiqueta>
                  ) : null}
                  {d.pedeDevolutiva &&
                    (pendente ? (
                      <Etiqueta
                        tom="aviso"
                        titulo="A Resolução CFP 06/2019 pede ao menos uma entrevista devolutiva"
                      >
                        Devolutiva pendente
                      </Etiqueta>
                    ) : (
                      <Etiqueta tom="sucesso">
                        {d.devolutiva?.em
                          ? `Devolutiva em ${dataBr(d.devolutiva.em)}`
                          : 'Sem devolutiva (motivo anotado)'}
                      </Etiqueta>
                    ))}
                  {d.assinado && <Etiqueta tom="sucesso">Assinado</Etiqueta>}
                  <button
                    type="button"
                    aria-expanded={expandido}
                    aria-label={`Registro de ${d.titulo}${d.numero ? ` nº ${d.numero}` : ''}`}
                    onClick={() => setAberto(expandido ? undefined : d.id)}
                    className="inline-flex h-8 items-center gap-1 rounded-ui px-1.5 text-xs font-semibold text-primaria hover:bg-superficie"
                  >
                    Registro
                    <ChevronDown
                      size={14}
                      aria-hidden
                      className={expandido ? 'rotate-180' : undefined}
                    />
                  </button>
                </div>
                {expandido && <RegistroDoDocumento d={d} ficha={ficha} aoMudar={recarregar} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const FORMAS: { valor: FormaEntrega; rotulo: string }[] = [
  { valor: 'maos', rotulo: 'Em mãos' },
  { valor: 'email', rotulo: 'Por e-mail' },
  { valor: 'whatsapp', rotulo: 'Por WhatsApp' },
  { valor: 'correio', rotulo: 'Pelo correio' },
  { valor: 'outro', rotulo: 'Outra forma' },
];

/** Entrega, devolutiva e PDF assinado de um documento emitido. */
function RegistroDoDocumento({
  d,
  ficha,
  aoMudar,
}: {
  d: DocumentoEmitido;
  ficha: FichaPaciente;
  aoMudar: () => void;
}) {
  const [entrega, setEntrega] = useState({
    em: d.entrega?.em ?? hojeLocal(),
    a: d.entrega?.a ?? d.destinatario ?? ficha.nome,
    forma: d.entrega?.forma ?? ('maos' as FormaEntrega),
  });
  const [devolutiva, setDevolutiva] = useState({
    em: d.devolutiva?.em ?? hojeLocal(),
    obs: d.devolutiva?.obs ?? '',
    aconteceu: d.devolutiva ? d.devolutiva.em !== null : true,
  });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<string>();

  async function fazer(acao: () => Promise<unknown>, ok: string) {
    setErros({});
    setAviso(undefined);
    try {
      await acao();
      setAviso(ok);
      aoMudar();
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'invalido') setErros(e.campos);
      else setAviso((e as Error).message);
    }
  }

  async function anexar(arquivo: File | undefined) {
    if (!arquivo) return;
    const pdf = new Uint8Array(await arquivo.arrayBuffer());
    await fazer(() => pedir('anexarAssinado', { id: d.id, pdf }), 'PDF assinado anexado.');
  }

  const nome = `${d.titulo}${d.numero ? ` nº ${d.numero}` : ''}`;
  return (
    <section
      aria-label={`Registro de ${nome}`}
      className="flex flex-col gap-4 rounded-xl border border-borda bg-superficie p-3 md:ml-[30px]"
    >
      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
        <legend className="mb-2 p-0 text-sm font-semibold">Entrega</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <CampoTexto
            rotulo="Data da entrega"
            type="date"
            value={entrega.em}
            onChange={(e) => setEntrega({ ...entrega, em: e.target.value })}
            erro={erros.em}
          />
          <CampoTexto
            rotulo="Entregue a"
            value={entrega.a}
            onChange={(e) => setEntrega({ ...entrega, a: e.target.value })}
            erro={erros.a}
          />
          <CampoEscolha
            rotulo="Como"
            value={entrega.forma}
            onChange={(e) => setEntrega({ ...entrega, forma: e.target.value as FormaEntrega })}
            opcoes={FORMAS}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao
            tamanho="medio"
            onClick={() =>
              void fazer(
                () => pedir('registrarEntrega', { id: d.id, entrega }),
                'Entrega registrada.',
              )
            }
          >
            Salvar entrega
          </Botao>
          {d.entrega && (
            <Botao
              tamanho="medio"
              variante="fantasma"
              onClick={() =>
                void fazer(
                  () => pedir('registrarEntrega', { id: d.id, entrega: null }),
                  'Entrega apagada.',
                )
              }
            >
              Apagar entrega
            </Botao>
          )}
        </div>
      </fieldset>

      {d.pedeDevolutiva && (
        <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
          <legend className="mb-2 flex items-center gap-1.5 p-0 text-sm font-semibold">
            Entrevista devolutiva
            <Info rotulo="Sobre a devolutiva">
              No relatório e no laudo a Resolução CFP 06/2019 pede ao menos uma entrevista
              devolutiva com a pessoa atendida ou o responsável (art. 18). Se não for possível,
              registre o motivo.
            </Info>
          </legend>
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={devolutiva.aconteceu}
              onChange={(e) => setDevolutiva({ ...devolutiva, aconteceu: e.target.checked })}
            />
            A devolutiva aconteceu
          </label>
          {devolutiva.aconteceu && (
            <CampoTexto
              rotulo="Data da devolutiva"
              type="date"
              value={devolutiva.em}
              onChange={(e) => setDevolutiva({ ...devolutiva, em: e.target.value })}
              erro={erros.em}
              className="sm:max-w-xs"
            />
          )}
          <CampoArea
            rotulo={devolutiva.aconteceu ? 'O que foi conversado (opcional)' : 'Por que não houve'}
            value={devolutiva.obs}
            onChange={(e) => setDevolutiva({ ...devolutiva, obs: e.target.value })}
            erro={erros.obs}
          />
          <Botao
            tamanho="medio"
            className="w-fit"
            onClick={() =>
              void fazer(
                () =>
                  pedir('registrarDevolutiva', {
                    id: d.id,
                    devolutiva: {
                      em: devolutiva.aconteceu ? devolutiva.em : null,
                      obs: devolutiva.obs,
                    },
                  }),
                'Devolutiva registrada.',
              )
            }
          >
            Salvar devolutiva
          </Botao>
        </fieldset>
      )}

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 flex items-center gap-1.5 p-0 text-sm font-semibold">
          PDF assinado
        </legend>
        <div className="flex flex-wrap items-center gap-2">
          <label className={`${estiloBotao({ tamanho: 'medio' })} w-fit cursor-pointer`}>
            <Upload size={16} aria-hidden />
            {d.assinado ? 'Trocar o PDF assinado' : 'Anexar o PDF assinado'}
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              aria-label={`Anexar o PDF assinado de ${nome}`}
              onChange={(e) => void anexar(e.target.files?.[0])}
            />
          </label>
          {d.assinado && (
            <>
              <Botao
                tamanho="medio"
                variante="suave"
                onClick={() =>
                  void baixarAssinado(d.id).then(entregar, (e: Error) => setAviso(e.message))
                }
              >
                <Download size={16} aria-hidden />
                Baixar o PDF assinado
              </Botao>
              <Botao
                tamanho="medio"
                variante="apagar"
                aria-label="Tirar o PDF assinado"
                onClick={() =>
                  void fazer(() => pedir('removerAssinado', { id: d.id }), 'PDF assinado tirado.')
                }
              >
                <Trash2 size={16} aria-hidden />
              </Botao>
            </>
          )}
          <ComoAssinar />
        </div>
      </fieldset>
      {aviso && (
        <p className="m-0 text-sm text-texto-suave" role="status">
          {aviso}
        </p>
      )}
    </section>
  );
}
