// A aba Documentos da ficha (redesenho de 25/10): em cima, o que dá para emitir (recibo,
// declaração, relatório do prontuário e os modelos da psicóloga); embaixo, tudo o que já saiu para
// o paciente, com o número e um botão para baixar o mesmo PDF de novo.
import { dataBr, formatarReais } from '@psixia/core';
import { Botao, Segmentado } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  CalendarCheck,
  ClipboardList,
  Download,
  FilePlus2,
  FileText,
  GraduationCap,
  type LucideIcon,
  Receipt,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '../banco/cliente';
import type { ModeloDocumento } from '../banco/modelosDocumento';
import type { FichaPaciente } from '../banco/pacientes';
import type { DocumentoEmitido } from '../banco/profissional';
import type { SessaoCompleta } from '../banco/sessoes';
import {
  baixarDeNovo,
  emitirDocumento,
  emitirDoModelo,
  entregar,
  FaltaProfissional,
} from '../documentos/emitir';
import { dataComDia } from './comum';
import { RelatorioPdf } from './Prontuario';

type Escolha =
  | { tipo: 'recibo' }
  | { tipo: 'declaracao' }
  | { tipo: 'relatorio' }
  | ModeloEscolhido;
type ModeloEscolhido = { tipo: 'modelo'; modelo: ModeloDocumento };

type Resultado =
  | { gerando: true }
  | { numero: string; arquivo: File }
  | { erro: string; semProfissional: boolean };

const ICONE_TIPO: Record<string, LucideIcon> = {
  recibo: Receipt,
  declaracao: CalendarCheck,
  relatorio: ClipboardList,
};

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

  async function gerar(fazer: () => Promise<{ numero: string; arquivo: File }>) {
    setResultado({ gerando: true });
    try {
      setResultado(await fazer());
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
    ...modelos.map((m) => ({
      escolha: { tipo: 'modelo', modelo: m } as const,
      nome: m.nome,
      sobre: 'Modelo seu',
      icone: FileText,
    })),
  ];
  const aberto = escolha && cartoes.find((c) => chave(c.escolha) === chave(escolha));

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
                disabled={resultado !== undefined && 'gerando' in resultado}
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
                ocupado={resultado !== undefined && 'gerando' in resultado}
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
            {escolha.tipo === 'modelo' && (
              <p className="m-0 text-sm text-texto-suave">
                {escolha.modelo.titulo} para {ficha.nome}, com a data de hoje.
              </p>
            )}
            <MostrarResultado resultado={resultado} />
          </section>
        )}
      </section>
      <Emitidos emitidos={emitidos} />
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
    </div>
  );
}

function Emitidos({ emitidos }: { emitidos: DocumentoEmitido[] | undefined }) {
  const [baixando, setBaixando] = useState<string>();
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
        <h3 id="emitidos-titulo" className="m-0 text-base font-semibold">
          Emitidos para o paciente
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
            const Icone = ICONE_TIPO[d.tipo] ?? FileText;
            return (
              <li
                key={d.id}
                className="flex items-center gap-3 border-t border-borda px-4 py-3 md:px-5"
              >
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
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
