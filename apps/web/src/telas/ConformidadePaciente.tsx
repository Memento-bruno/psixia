// A seção "Prontuário" da ficha (grupo G, 06/11): o que o CFP e a LGPD pedem deste paciente.
// Exportar o prontuário (para o paciente ou para transferência), a pasta restrita de testes, o
// registro do atendimento online e a guarda de 5 anos com o pedido de exclusão.
import { dataBr, hojeLocal, idade } from '@psixia/core';
import { Botao, CampoArea, CampoTexto, Etiqueta, Info } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Lock,
  Paperclip,
  Pencil,
  ShieldCheck,
  Trash2,
  Video,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import {
  AVISO_ONLINE,
  LINK_SATEPSI,
  type Psicologa,
  respostaAoPedido,
  situacaoEpsi,
} from '../app/conformidade';
import { confirmarApagar } from '../app/guarda';
import { pedir } from '../banco/cliente';
import type {
  AnexoRestrito,
  CadastroEpsi,
  ConformidadePaciente,
  DadosAnexo,
} from '../banco/conformidade';
import type { FinalidadeExportacao } from '../banco/exportarProntuario';
import type { FichaPaciente } from '../banco/pacientes';
import { exportarProntuarioPdf } from '../documentos/conformidade';
import { entregar, FaltaProfissional } from '../documentos/emitir';

/** Cartão desta seção: título, ⓘ e conteúdo, como os da ficha. */
function Cartao({
  titulo,
  icone: Icone,
  info,
  acao,
  children,
}: {
  titulo: string;
  icone: typeof Lock;
  info?: ReactNode;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5"
    >
      <header className="flex min-h-7 items-center gap-2">
        <Icone size={16} aria-hidden className="shrink-0 text-primaria" />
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

/** Avisa a etiqueta do alto da ficha que o pedido de exclusão mudou. */
const EVENTO = 'psixia:conformidade';

export function AbaConformidade({ ficha }: { ficha: FichaPaciente }) {
  const [c, setC] = useState<ConformidadePaciente>();
  const recarregar = useCallback(
    () =>
      pedir('conformidadePaciente', { pacienteId: ficha.id }).then((r) => {
        setC(r);
        window.dispatchEvent(new Event(EVENTO));
      }),
    [ficha.id],
  );
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <ExportarProntuario ficha={ficha} />
      <PastaRestrita ficha={ficha} aoMudar={() => void recarregar()} />
      <AtendimentoOnline ficha={ficha} conformidade={c} aoSalvar={() => void recarregar()} />
      <GuardaEExclusao ficha={ficha} conformidade={c} aoMudar={() => void recarregar()} />
    </div>
  );
}

// ─── Exportar ────────────────────────────────────────────────────────────────────────────────

function ExportarProntuario({ ficha }: { ficha: FichaPaciente }) {
  const [finalidade, setFinalidade] = useState<FinalidadeExportacao>('paciente');
  const [incluirRestrita, setIncluirRestrita] = useState(false);
  const [incluirSensiveis, setIncluirSensiveis] = useState(false);
  const [estado, setEstado] = useState<
    | { gerando: true }
    | { numero: string; arquivo: File; restritosOmitidos: number }
    | { erro: string; semProfissional: boolean }
  >();

  async function gerar() {
    setEstado({ gerando: true });
    try {
      const r = await exportarProntuarioPdf(ficha.id, {
        finalidade,
        incluirRestrita,
        incluirSensiveis,
      });
      setEstado(r);
      await entregar(r.arquivo);
    } catch (e) {
      setEstado({ erro: (e as Error).message, semProfissional: e instanceof FaltaProfissional });
    }
  }

  return (
    <Cartao
      titulo="Exportar prontuário"
      icone={FileDown}
      info="O paciente tem direito de acesso ao próprio prontuário (Res. CFP 01/2009). O PDF traz identificação, demanda, evoluções, questionários, documentos emitidos e encerramento. Fica registrado nos documentos do paciente."
    >
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 text-sm font-medium">Para quem</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="finalidade"
            checked={finalidade === 'paciente'}
            onChange={() => setFinalidade('paciente')}
          />
          Para o próprio paciente
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="finalidade"
            checked={finalidade === 'transferencia'}
            onChange={() => setFinalidade('transferencia')}
          />
          Para transferência a outra psicóloga
        </label>
      </fieldset>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={incluirRestrita}
          onChange={(e) => setIncluirRestrita(e.target.checked)}
          className="mt-1"
        />
        <span>Incluir a pasta restrita (testes e anexos)</span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={incluirSensiveis}
          onChange={(e) => setIncluirSensiveis(e.target.checked)}
          className="mt-1"
        />
        <span>Incluir os campos sensíveis da anamnese</span>
      </label>
      <Botao
        variante="primaria"
        className="w-fit"
        disabled={estado !== undefined && 'gerando' in estado}
        onClick={() => void gerar()}
      >
        <FileDown size={16} aria-hidden />
        {estado && 'gerando' in estado ? 'Gerando o PDF…' : 'Gerar PDF do prontuário'}
      </Botao>
      {estado && 'numero' in estado && (
        <p role="status" className="m-0 rounded-ui bg-sucesso-fundo p-3 text-sm text-sucesso">
          Prontuário nº {estado.numero} gerado.
          {estado.restritosOmitidos > 0 &&
            ` ${estado.restritosOmitidos} ${estado.restritosOmitidos === 1 ? 'item da pasta restrita ficou' : 'itens da pasta restrita ficaram'} de fora.`}{' '}
          <button
            type="button"
            onClick={() => void entregar(estado.arquivo)}
            className="font-semibold underline"
          >
            Baixar de novo
          </button>
        </p>
      )}
      {estado && 'erro' in estado && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">
          {estado.erro}{' '}
          {estado.semProfissional && (
            <Link to="/configuracoes/profissional" className="font-semibold text-perigo">
              Abrir Dados profissionais
            </Link>
          )}
        </p>
      )}
    </Cartao>
  );
}

// ─── Pasta restrita ──────────────────────────────────────────────────────────────────────────

const tamanho = (n: number) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`;

function PastaRestrita({ ficha, aoMudar }: { ficha: FichaPaciente; aoMudar: () => void }) {
  const [anexos, setAnexos] = useState<AnexoRestrito[]>();
  const [editando, setEditando] = useState<AnexoRestrito | 'novo'>();
  const carregar = useCallback(
    () => pedir('listarAnexos', { pacienteId: ficha.id }).then(setAnexos),
    [ficha.id],
  );
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function baixar(a: AnexoRestrito) {
    const arq = await pedir('obterArquivoAnexo', { id: a.id });
    if (arq) await entregar(new File([arq.bytes as BlobPart], arq.nome, { type: arq.mime }));
  }

  async function apagar(a: AnexoRestrito) {
    const ok = await confirmarApagar(`Mandar “${a.titulo}” para a lixeira?`, {
      anexoIds: [a.id],
    });
    if (!ok) return;
    await pedir('arquivarAnexo', { id: a.id });
    await carregar();
    aoMudar();
  }

  return (
    <Cartao
      titulo="Pasta restrita"
      icone={Lock}
      info="Resultados de testes psicológicos e anexos que só você vê. Ficam fora da exportação para o paciente, a não ser que você marque para incluir. Os testes precisam ter parecer favorável no SATEPSI."
      acao={
        !editando && (
          <Botao variante="suave" tamanho="pequeno" onClick={() => setEditando('novo')}>
            <Paperclip size={14} aria-hidden />
            Adicionar
          </Botao>
        )
      }
    >
      {editando && (
        <FormAnexo
          pacienteId={ficha.id}
          anexo={editando === 'novo' ? undefined : editando}
          aoFechar={async (salvou) => {
            setEditando(undefined);
            if (salvou) {
              await carregar();
              aoMudar();
            }
          }}
        />
      )}
      {anexos === undefined ? null : anexos.length === 0 ? (
        !editando && (
          <p className="m-0 text-sm text-texto-suave">
            Nada guardado aqui ainda. Use para o resultado de um teste ou um laudo recebido.
          </p>
        )
      ) : (
        <ul aria-label="Itens da pasta restrita" className="m-0 flex list-none flex-col gap-2 p-0">
          {anexos.map((a) => (
            <li
              key={a.id}
              className="flex flex-col gap-1 rounded-xl border border-borda-suave bg-superficie px-3 py-2.5"
            >
              <div className="flex items-start gap-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold break-words">{a.titulo}</span>
                  <span className="text-xs text-texto-suave tabular-nums">
                    {[
                      a.data ? dataBr(a.data) : null,
                      a.nomeArquivo
                        ? `${a.nomeArquivo}${a.tamanho ? ` · ${tamanho(a.tamanho)}` : ''}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Sem data'}
                  </span>
                </span>
                {a.nomeArquivo && (
                  <Botao
                    variante="fantasma"
                    tamanho="pequeno"
                    icone
                    aria-label={`Baixar ${a.titulo}`}
                    title="Baixar o arquivo"
                    onClick={() => void baixar(a)}
                  >
                    <Download size={15} aria-hidden />
                  </Botao>
                )}
                <Botao
                  variante="fantasma"
                  tamanho="pequeno"
                  icone
                  aria-label={`Editar ${a.titulo}`}
                  title="Editar"
                  onClick={() => setEditando(a)}
                >
                  <Pencil size={15} aria-hidden />
                </Botao>
                <Botao
                  variante="apagar"
                  tamanho="pequeno"
                  icone
                  aria-label={`Mandar ${a.titulo} para a lixeira`}
                  title="Mandar para a lixeira"
                  onClick={() => void apagar(a)}
                >
                  <Trash2 size={15} aria-hidden />
                </Botao>
              </div>
              {a.observacoes && (
                <p className="m-0 text-sm whitespace-pre-wrap break-words">{a.observacoes}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <a
        href={LINK_SATEPSI}
        target="_blank"
        rel="noreferrer"
        className="alvo-toque inline-flex w-fit items-center gap-1 text-xs font-semibold text-primaria no-underline"
      >
        Consultar testes no SATEPSI (CFP)
        <ExternalLink size={12} aria-hidden />
      </a>
    </Cartao>
  );
}

function FormAnexo({
  pacienteId,
  anexo,
  aoFechar,
}: {
  pacienteId: string;
  anexo: AnexoRestrito | undefined;
  aoFechar: (salvou: boolean) => void;
}) {
  const [titulo, setTitulo] = useState(anexo?.titulo ?? '');
  const [data, setData] = useState(anexo?.data ?? hojeLocal());
  const [observacoes, setObservacoes] = useState(anexo?.observacoes ?? '');
  const [arquivo, setArquivo] = useState<File | null>();
  const [erro, setErro] = useState<string>();
  const [gravando, setGravando] = useState(false);

  async function salvar() {
    setGravando(true);
    setErro(undefined);
    try {
      const dados: DadosAnexo = {
        titulo,
        data: data || null,
        observacoes: observacoes || null,
        ...(arquivo
          ? {
              arquivo: {
                nome: arquivo.name,
                mime: arquivo.type,
                bytes: new Uint8Array(await arquivo.arrayBuffer()),
              },
            }
          : {}),
      };
      await pedir('salvarAnexo', { pacienteId, dados, ...(anexo ? { id: anexo.id } : {}) });
      aoFechar(true);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setGravando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-borda p-3">
      <CampoTexto
        rotulo="Nome do item"
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
        placeholder="Ex.: teste de atenção, resultado"
      />
      <CampoTexto
        rotulo="Data"
        type="date"
        value={data}
        onChange={(e) => setData(e.target.value)}
      />
      <CampoArea
        rotulo="Anotações"
        value={observacoes}
        onChange={(e) => setObservacoes(e.target.value)}
      />
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        <span className="flex items-center gap-1.5">
          Arquivo (opcional)
          <Info rotulo="Sobre o arquivo">
            PDF ou foto, até 4 MB. Vai cifrado, como o resto do prontuário.
          </Info>
        </span>
        <input
          type="file"
          accept="application/pdf,image/*"
          aria-label="Escolher arquivo da pasta restrita"
          onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
          className="text-sm"
        />
        {anexo?.nomeArquivo && !arquivo && (
          <span className="text-xs font-normal text-texto-suave">
            Arquivo atual: {anexo.nomeArquivo}
          </span>
        )}
      </label>
      {erro && (
        <p role="alert" className="m-0 text-sm text-perigo">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Botao variante="primaria" disabled={gravando} onClick={() => void salvar()}>
          {gravando ? 'Salvando…' : 'Salvar na pasta restrita'}
        </Botao>
        <Botao variante="fantasma" disabled={gravando} onClick={() => aoFechar(false)}>
          Cancelar
        </Botao>
      </div>
    </div>
  );
}

// ─── Atendimento online ──────────────────────────────────────────────────────────────────────

export function ehMenor(ficha: FichaPaciente, hoje: string): boolean {
  const anos =
    ficha.nascimento && ficha.nascimento_confirmado ? idade(ficha.nascimento, hoje) : null;
  return anos !== null && anos < 18;
}

/** O e-Psi da psicóloga (Dados profissionais), para os avisos do atendimento online. */
export function useEpsi(): CadastroEpsi | null | undefined {
  const [epsi, setEpsi] = useState<CadastroEpsi | null>();
  useEffect(() => {
    void pedir('obterConfigConformidade', {}).then((c) => setEpsi(c.epsi));
  }, []);
  return epsi;
}

/** O formulário curto da justificativa (usado aqui e no lembrete ao marcar a sessão online). */
export function RegistroOnline({
  ficha,
  inicial,
  aoSalvar,
}: {
  ficha: FichaPaciente;
  inicial?: ConformidadePaciente['online'] | undefined;
  aoSalvar: () => void;
}) {
  const hoje = hojeLocal();
  const menor = ehMenor(ficha, hoje);
  const [justificativa, setJustificativa] = useState(inicial?.justificativa ?? '');
  const [responsavel, setResponsavel] = useState(inicial?.responsavel ?? false);
  const [erro, setErro] = useState<string>();
  const [gravando, setGravando] = useState(false);
  async function salvar() {
    setGravando(true);
    setErro(undefined);
    try {
      await pedir('registrarOnline', { pacienteId: ficha.id, justificativa, responsavel });
      aoSalvar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setGravando(false);
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <CampoArea
        rotulo="Justificativa do atendimento online"
        value={justificativa}
        onChange={(e) => setJustificativa(e.target.value)}
        placeholder="Ex.: mora em outra cidade; horário de trabalho"
        rows={2}
      />
      {menor && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={responsavel}
            onChange={(e) => setResponsavel(e.target.checked)}
            className="mt-1"
          />
          <span>Paciente menor de idade: o responsável consentiu com o atendimento online</span>
        </label>
      )}
      {erro && (
        <p role="alert" className="m-0 text-xs text-perigo">
          {erro}
        </p>
      )}
      <Botao
        variante="secundaria"
        tamanho="medio"
        className="w-fit"
        disabled={gravando}
        onClick={() => void salvar()}
      >
        {gravando ? 'Registrando…' : 'Registrar no prontuário'}
      </Botao>
    </div>
  );
}

function AtendimentoOnline({
  ficha,
  conformidade,
  aoSalvar,
}: {
  ficha: FichaPaciente;
  conformidade: ConformidadePaciente | undefined;
  aoSalvar: () => void;
}) {
  const epsi = useEpsi();
  const [editando, setEditando] = useState(false);
  const online = conformidade?.online;
  const sessoesOnline = ficha.sessoes.filter((s) => s.online).length;
  const sEpsi = epsi === undefined ? null : situacaoEpsi(epsi, hojeLocal());
  return (
    <Cartao
      titulo="Atendimento online"
      icone={Video}
      info={AVISO_ONLINE}
      acao={
        online &&
        !editando && (
          <Botao variante="link" tamanho="pequeno" onClick={() => setEditando(true)}>
            Editar
          </Botao>
        )
      }
    >
      <p className="m-0 text-xs text-texto-suave">
        {sessoesOnline === 0
          ? 'Nenhuma sessão online com este paciente.'
          : `${sessoesOnline} ${sessoesOnline === 1 ? 'sessão online' : 'sessões online'} com este paciente.`}
        {sEpsi && sEpsi !== 'ok' && (
          <>
            {' '}
            <Link to="/configuracoes/profissional" className="font-semibold text-aviso">
              {sEpsi === 'sem'
                ? 'Seu cadastro e-Psi não está preenchido.'
                : sEpsi === 'vencido'
                  ? 'Seu cadastro e-Psi venceu.'
                  : 'Seu cadastro e-Psi vence em breve.'}
            </Link>
          </>
        )}
      </p>
      {conformidade === undefined ? null : online && !editando ? (
        <div className="flex flex-col gap-1 rounded-xl bg-superficie px-3 py-2.5">
          <span className="text-xs text-texto-suave">
            Registrado em{' '}
            {online.registradoEm ? dataBr(hojeLocal(new Date(online.registradoEm))) : '—'}
            {ehMenor(ficha, hojeLocal()) &&
              (online.responsavel
                ? ' · responsável consentiu'
                : ' · falta o consentimento do responsável')}
          </span>
          <p className="m-0 text-sm whitespace-pre-wrap break-words">{online.justificativa}</p>
        </div>
      ) : (
        <RegistroOnline
          ficha={ficha}
          inicial={online}
          aoSalvar={() => {
            setEditando(false);
            aoSalvar();
          }}
        />
      )}
    </Cartao>
  );
}

// ─── Guarda e pedido de exclusão ─────────────────────────────────────────────────────────────

function GuardaEExclusao({
  ficha,
  conformidade: c,
  aoMudar,
}: {
  ficha: FichaPaciente;
  conformidade: ConformidadePaciente | undefined;
  aoMudar: () => void;
}) {
  const [abrindo, setAbrindo] = useState(false);
  const [pedidoEm, setPedidoEm] = useState(hojeLocal());
  const [erro, setErro] = useState<string>();
  const [copiado, setCopiado] = useState(false);
  const [psicologa, setPsicologa] = useState<Psicologa>();
  useEffect(() => {
    void Promise.all([pedir('obterProfissional', {}), pedir('obterTratamento', {})]).then(
      ([p, t]) =>
        setPsicologa({
          nome: p?.nome ?? '',
          crp: p?.crp ?? '',
          genero: t.genero,
          titulo: t.titulo,
        }),
    );
  }, []);
  if (!c) return null;
  const g = c.guarda;
  const pedido = c.pedido;
  const hoje = hojeLocal();

  async function registrar() {
    setErro(undefined);
    try {
      await pedir('registrarPedidoExclusao', { pacienteId: ficha.id, pedidoEm });
      setAbrindo(false);
      aoMudar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function cancelar() {
    if (!window.confirm('Cancelar o pedido de exclusão deste paciente?')) return;
    await pedir('cancelarPedidoExclusao', { pacienteId: ficha.id });
    aoMudar();
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Sem permissão: o texto continua à mostra para copiar à mão.
    }
  }

  return (
    <Cartao
      titulo="Guarda e LGPD"
      icone={ShieldCheck}
      info="A Resolução CFP 01/2009 pede que o prontuário fique guardado por no mínimo 5 anos desde o último atendimento. A LGPD permite essa guarda (art. 16, I) mesmo quando o paciente pede a exclusão: o pedido fica marcado e o Início avisa quando já puder apagar."
    >
      <dl className="m-0 grid grid-cols-2 gap-2.5">
        <div className="flex flex-col rounded-xl bg-superficie px-3 py-2.5">
          <dt className="text-xs text-texto-suave">Último registro</dt>
          <dd className="m-0 text-sm font-semibold tabular-nums">
            {g.ultimoRegistro ? dataBr(g.ultimoRegistro) : '—'}
          </dd>
        </div>
        <div className="flex flex-col rounded-xl bg-superficie px-3 py-2.5">
          <dt className="text-xs text-texto-suave">Guardar até</dt>
          <dd className="m-0 text-sm font-semibold tabular-nums">
            {g.guardaAte ? dataBr(g.guardaAte) : '—'}
          </dd>
        </div>
      </dl>
      {c.pedido ? (
        <div className="flex flex-col gap-2 rounded-xl border border-aviso/40 bg-aviso-fundo p-3">
          <p className="m-0 text-sm text-aviso">
            <strong>
              Pedido de exclusão em {dataBr(c.pedido.pedidoEm)}; apagar a partir de{' '}
              {dataBr(c.pedido.aPartirDe)}.
            </strong>
            {c.pedido.aPartirDe <= hoje
              ? ' O prazo já chegou: mande o paciente para a lixeira e, lá, apague de vez.'
              : ' Até lá o prontuário fica guardado, sem uso para outra finalidade, e o paciente fica fora das campanhas.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {psicologa && (
              <Botao
                tamanho="medio"
                onClick={() =>
                  pedido && void copiar(respostaAoPedido(ficha.nome, pedido, psicologa))
                }
              >
                <Copy size={15} aria-hidden />
                {copiado ? 'Resposta copiada' : 'Copiar resposta ao paciente'}
              </Botao>
            )}
            <Botao variante="fantasma" tamanho="medio" onClick={() => void cancelar()}>
              Cancelar pedido
            </Botao>
          </div>
        </div>
      ) : abrindo ? (
        <div className="flex flex-col gap-3 rounded-xl border border-borda p-3">
          <p className="m-0 text-sm">
            O paciente tem direito de pedir a exclusão (LGPD, art. 18). Mas o prontuário é de guarda
            obrigatória: fica guardado até{' '}
            <strong>
              {g.guardaAte && g.guardaAte > pedidoEm ? dataBr(g.guardaAte) : dataBr(pedidoEm)}
            </strong>{' '}
            e só depois pode ser apagado. O paciente sai das campanhas (não recebe mais mensagens).
          </p>
          <CampoTexto
            rotulo="Data do pedido"
            type="date"
            value={pedidoEm}
            max={hoje}
            onChange={(e) => setPedidoEm(e.target.value)}
            erro={erro}
          />
          <div className="flex flex-wrap gap-2">
            <Botao variante="primaria" onClick={() => void registrar()}>
              Registrar pedido de exclusão
            </Botao>
            <Botao variante="fantasma" onClick={() => setAbrindo(false)}>
              Cancelar
            </Botao>
          </div>
        </div>
      ) : (
        <Botao className="w-fit" onClick={() => setAbrindo(true)}>
          Paciente pediu para apagar os dados
        </Botao>
      )}
    </Cartao>
  );
}

/** Etiqueta no alto da ficha quando há pedido de exclusão. */
export function EtiquetaExclusao({ pacienteId }: { pacienteId: string }) {
  const [pedido, setPedido] = useState<ConformidadePaciente['pedido']>(null);
  useEffect(() => {
    const ler = () =>
      void pedir('conformidadePaciente', { pacienteId }).then((c) => setPedido(c.pedido));
    ler();
    window.addEventListener(EVENTO, ler);
    return () => window.removeEventListener(EVENTO, ler);
  }, [pacienteId]);
  if (!pedido) return null;
  return (
    <Etiqueta tom="aviso" titulo={`Pedido de exclusão em ${dataBr(pedido.pedidoEm)}`}>
      <ShieldCheck size={13} aria-hidden />
      Apagar a partir de {dataBr(pedido.aPartirDe)}
    </Etiqueta>
  );
}

/**
 * Ao marcar a primeira sessão online do paciente: lembrete discreto de registrar a justificativa
 * (e o consentimento do responsável, se for menor). Some quando já está registrado.
 */
export function LembreteOnline({
  ficha,
  sessaoId,
}: {
  ficha: FichaPaciente;
  sessaoId?: string | undefined;
}) {
  const [registrado, setRegistrado] = useState<boolean>();
  const [abrir, setAbrir] = useState(false);
  const epsi = useEpsi();
  useEffect(() => {
    void pedir('conformidadePaciente', { pacienteId: ficha.id }).then((c) =>
      setRegistrado(!!c.online?.justificativa),
    );
  }, [ficha.id]);
  const primeira = !ficha.sessoes.some((s) => s.online && s.id !== sessaoId);
  if (registrado !== false || !primeira) return null;
  const menor = ehMenor(ficha, hojeLocal());
  const sEpsi = epsi === undefined ? null : situacaoEpsi(epsi, hojeLocal());
  return (
    <div className="flex flex-col gap-2 rounded-ui bg-superficie px-3 py-2 text-xs text-texto-suave">
      <p className="m-0 flex items-start gap-1.5">
        <span className="flex-1">
          Primeira sessão online de {ficha.nome.split(' ')[0]}: registre no prontuário por que o
          atendimento online serve a este paciente
          {menor ? ' e o consentimento do responsável' : ''}.
          {sEpsi === 'sem' || sEpsi === 'vencido' ? ' Confira também o seu cadastro e-Psi.' : ''}
        </span>
        <Info rotulo="Sobre o atendimento online">{AVISO_ONLINE}</Info>
      </p>
      {abrir ? (
        <RegistroOnline ficha={ficha} aoSalvar={() => setRegistrado(true)} />
      ) : (
        <Botao variante="link" tamanho="pequeno" className="w-fit" onClick={() => setAbrir(true)}>
          Registrar justificativa
        </Botao>
      )}
    </div>
  );
}
