// Autorizações dos convênios e a guia TISS (Grupo F, pedido do Bruno, 06/11).
// - Na ficha do paciente de convênio (seção Convênio): as autorizações (número da guia, senha,
//   carteirinha, sessões autorizadas, validade), quantas já foram usadas e o aviso quando falta
//   pouco ou vai vencer.
// - Em Configurações › Tipos de paciente e convênios: os avisos de todos os pacientes e a
//   exportação do lote de guias TISS em XML, para conferir e enviar pelo portal do convênio.
import { dataBr, formatarReais, hojeLocal, lerReais } from '@psixia/core';
import {
  Botao,
  CampoArea,
  CampoEscolha,
  CampoTexto,
  Etiqueta,
  estiloBotao,
  Info,
} from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { FileCode2, PenLine, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { somarDias } from '../app/analises';
import {
  avisosDeAutorizacao,
  type SituacaoAutorizacao,
  type UsoAutorizacao,
  usoDasAutorizacoes,
} from '../app/autorizacoes';
import { useSessao } from '../app/sessao';
import {
  conferirLote,
  guiasDoPeriodo,
  montarLoteTiss,
  TUSS_PSICOTERAPIA_INDIVIDUAL,
  VERSAO_TISS,
} from '../app/tiss';
import type { Autorizacao, DadosAutorizacao } from '../banco/autorizacoes';
import { ErroBanco, pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import { entregar } from '../documentos/emitir';
import { reais } from './FormPaciente';

export function useAutorizacoes(pacienteId?: string) {
  const [lista, setLista] = useState<Autorizacao[]>();
  const recarregar = useCallback(async () => {
    setLista(await pedir('listarAutorizacoes', pacienteId ? { pacienteId } : {}));
  }, [pacienteId]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  return { lista, recarregar };
}

const TOM: Record<SituacaoAutorizacao, 'sucesso' | 'aviso' | 'perigo'> = {
  ok: 'sucesso',
  acabando: 'aviso',
  vencendo: 'aviso',
  esgotada: 'perigo',
  vencida: 'perigo',
};
const NOME_SITUACAO: Record<SituacaoAutorizacao, string> = {
  ok: 'Em dia',
  acabando: 'Acabando',
  vencendo: 'Vencendo',
  esgotada: 'Esgotada',
  vencida: 'Vencida',
};

/** A ficha tem a seção Convênio quando o paciente é de um tipo com cadastro (não plataforma). */
export function temSecaoConvenio(ficha: Pick<FichaPaciente, 'tipo' | 'convenio_id'>): boolean {
  return !!ficha.convenio_id && ficha.tipo !== 'plataforma';
}

// ─── Ficha ──────────────────────────────────────────────────────────────────────────────────

export function AbaConvenio({ ficha }: { ficha: FichaPaciente }) {
  const { pacientes, atendimento } = useSessao();
  const { lista, recarregar } = useAutorizacoes(ficha.id);
  const [editando, setEditando] = useState<Autorizacao | 'nova' | null>(null);
  const hoje = hojeLocal();
  const usos = useMemo(
    () => (lista ? usoDasAutorizacoes(lista, pacientes, hoje) : []),
    [lista, pacientes, hoje],
  );
  const convenio = atendimento.convenios.find((c) => c.id === ficha.convenio_id);
  if (!lista) return null;
  return (
    <section
      aria-label="Autorizações do convênio"
      className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <header className="flex flex-wrap items-center gap-2">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
        >
          <ShieldCheck size={16} />
        </span>
        <h2 className="m-0 flex min-w-0 flex-1 items-center gap-1.5 text-base font-semibold">
          Autorizações{convenio ? ` · ${convenio.nome}` : ''}
          <Info rotulo="Sobre as autorizações">
            Cada guia autorizada pelo convênio: quantas sessões e até quando. As sessões em que o
            paciente veio, pelo convênio, vão gastando a autorização mais antiga que ainda vale. O
            aviso aparece quando faltam 2 sessões ou 7 dias.
          </Info>
        </h2>
        {editando === null && (
          <Botao onClick={() => setEditando('nova')}>
            <Plus size={16} aria-hidden />
            Nova autorização
          </Botao>
        )}
      </header>
      {editando !== null && (
        <FormAutorizacao
          ficha={ficha}
          autorizacao={editando === 'nova' ? undefined : editando}
          aoFechar={() => setEditando(null)}
          aoGravar={async () => {
            setEditando(null);
            await recarregar();
          }}
        />
      )}
      {usos.length === 0 && editando === null ? (
        <p className="m-0 text-sm text-texto-suave">
          Nenhuma autorização ainda. Quando o convênio liberar as sessões, toque em “Nova
          autorização” e anote o número da guia, a senha, quantas sessões e a validade.
        </p>
      ) : (
        <ul aria-label="Autorizações" className="m-0 flex list-none flex-col p-0">
          {[...usos].reverse().map((u) => (
            <LinhaAutorizacao
              key={u.autorizacao.id}
              u={u}
              aoEditar={() => setEditando(u.autorizacao)}
              aoApagar={async () => {
                if (!window.confirm('Apagar esta autorização?')) return;
                await pedir('excluirAutorizacao', { id: u.autorizacao.id });
                await recarregar();
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function LinhaAutorizacao({
  u,
  aoEditar,
  aoApagar,
}: {
  u: UsoAutorizacao;
  aoEditar: () => void;
  aoApagar: () => Promise<void>;
}) {
  const a = u.autorizacao;
  const pct = Math.min(100, Math.round((u.usadas / a.sessoesAutorizadas) * 100));
  return (
    <li className="flex flex-col gap-2 border-t border-borda-suave py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
            Guia {a.numeroGuia ?? 'sem número'}
            <Etiqueta tom={TOM[u.situacao]}>{NOME_SITUACAO[u.situacao]}</Etiqueta>
          </span>
          <span className="text-xs text-texto-suave">
            {a.senha ? `Senha ${a.senha} · ` : ''}
            desde {dataBr(a.inicio)}
            {a.validade ? ` · válida até ${dataBr(a.validade)}` : ''}
            {a.carteira ? ` · carteirinha ${a.carteira}` : ''}
          </span>
        </span>
        <button
          type="button"
          aria-label={`Editar guia ${a.numeroGuia ?? ''}`.trim()}
          onClick={aoEditar}
          className={estiloBotao({ variante: 'fantasma', tamanho: 'medio', icone: true })}
        >
          <PenLine size={16} aria-hidden />
        </button>
        <button
          type="button"
          aria-label={`Apagar guia ${a.numeroGuia ?? ''}`.trim()}
          onClick={() => void aoApagar()}
          className={estiloBotao({ variante: 'apagar', tamanho: 'medio', icone: true })}
        >
          <Trash2 size={16} aria-hidden />
        </button>
      </div>
      <div className="flex flex-col gap-1">
        <div className="h-2 overflow-hidden rounded-full bg-superficie" aria-hidden>
          <div
            className={`h-full rounded-full ${u.situacao === 'ok' ? 'bg-sucesso' : u.situacao === 'acabando' || u.situacao === 'vencendo' ? 'bg-aviso' : 'bg-perigo'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-xs text-texto tabular-nums">
          {u.usadas} de {a.sessoesAutorizadas}{' '}
          {a.sessoesAutorizadas === 1 ? 'sessão usada' : 'sessões usadas'} ·{' '}
          {Math.max(0, u.restantes)} {u.restantes === 1 ? 'restante' : 'restantes'}
          {u.agendadas > 0 && ` · ${u.agendadas} ${u.agendadas === 1 ? 'agendada' : 'agendadas'}`}
        </span>
        {u.aviso && (
          <p role="status" className="m-0 rounded-ui bg-aviso-fundo px-2 py-1 text-xs text-aviso">
            {u.aviso}
          </p>
        )}
      </div>
    </li>
  );
}

function FormAutorizacao({
  ficha,
  autorizacao: a,
  aoFechar,
  aoGravar,
}: {
  ficha: FichaPaciente;
  autorizacao?: Autorizacao | undefined;
  aoFechar: () => void;
  aoGravar: () => Promise<void>;
}) {
  const { atendimento } = useSessao();
  const convenios = atendimento.convenios.filter((c) => c.tipo !== 'plataforma');
  const [convenioId, setConvenioId] = useState(a?.convenioId ?? ficha.convenio_id ?? '');
  const [numeroGuia, setNumeroGuia] = useState(a?.numeroGuia ?? '');
  const [senha, setSenha] = useState(a?.senha ?? '');
  const [carteira, setCarteira] = useState(a?.carteira ?? '');
  const [sessoes, setSessoes] = useState(a ? String(a.sessoesAutorizadas) : '');
  const [inicio, setInicio] = useState(a?.inicio ?? hojeLocal());
  const [validade, setValidade] = useState(a?.validade ?? '');
  const [codigo, setCodigo] = useState(a?.codigoProcedimento ?? TUSS_PSICOTERAPIA_INDIVIDUAL);
  const [valor, setValor] = useState(reais(a?.valorCentavos ?? null));
  const [observacao, setObservacao] = useState(a?.observacao ?? '');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    const v = valor.trim() ? lerReais(valor) : null;
    if (valor.trim() && v === null)
      return setErros({ valorCentavos: 'Valor inválido. Ex.: 90,00' });
    const dados: DadosAutorizacao = {
      pacienteId: ficha.id,
      convenioId,
      numeroGuia,
      senha,
      carteira,
      sessoesAutorizadas: Number(sessoes.trim() || 'NaN'),
      inicio,
      validade: validade || null,
      codigoProcedimento: codigo,
      valorCentavos: v,
      observacao,
    };
    setGravando(true);
    try {
      await pedir('salvarAutorizacao', { id: a?.id ?? null, dados });
      await aoGravar();
    } catch (x) {
      if (x instanceof ErroBanco && x.codigo === 'invalido') setErros(x.campos);
      else throw x;
    } finally {
      setGravando(false);
    }
  }

  return (
    <form
      onSubmit={(ev) => void salvar(ev)}
      noValidate
      aria-label={a ? 'Editar autorização' : 'Nova autorização'}
      className="flex flex-col gap-3 rounded-ui bg-superficie p-3"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CampoEscolha
          rotulo="Convênio"
          value={convenioId}
          onChange={(e) => setConvenioId(e.target.value)}
          erro={erros.convenioId}
          opcoes={[
            { valor: '', rotulo: 'Escolha' },
            ...convenios.map((c) => ({ valor: c.id, rotulo: c.nome })),
          ]}
        />
        <CampoTexto
          rotulo="Sessões autorizadas"
          inputMode="numeric"
          value={sessoes}
          onChange={(e) => setSessoes(e.target.value.replace(/\D/g, ''))}
          erro={erros.sessoesAutorizadas}
        />
        <CampoTexto
          rotulo="Número da guia"
          value={numeroGuia}
          onChange={(e) => setNumeroGuia(e.target.value)}
        />
        <CampoTexto rotulo="Senha" value={senha} onChange={(e) => setSenha(e.target.value)} />
        <CampoTexto
          rotulo="Carteirinha do paciente"
          value={carteira}
          onChange={(e) => setCarteira(e.target.value)}
          ajuda="O número da carteirinha do convênio. Vai na guia TISS."
        />
        <CampoTexto
          rotulo="Valor pago por sessão (R$)"
          inputMode="decimal"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          erro={erros.valorCentavos}
          placeholder="0,00"
          ajuda="O que o convênio paga por sessão. Vazio: vale o valor de cada sessão."
        />
        <CampoTexto
          rotulo="Válida desde"
          type="date"
          value={inicio}
          onChange={(e) => setInicio(e.target.value)}
          erro={erros.inicio}
        />
        <CampoTexto
          rotulo="Válida até"
          type="date"
          value={validade}
          onChange={(e) => setValidade(e.target.value)}
          erro={erros.validade}
        />
        <CampoTexto
          rotulo="Código do procedimento (TUSS)"
          inputMode="numeric"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 8))}
          erro={erros.codigoProcedimento}
          ajuda="O código que o convênio usa para a sessão, na tabela TUSS (8 números). Confira na guia ou com o convênio: cada operadora pode pedir um."
        />
      </div>
      <CampoArea
        rotulo="Observação"
        value={observacao}
        onChange={(e) => setObservacao(e.target.value)}
        rows={2}
      />
      <div className="flex justify-end gap-2">
        <Botao onClick={aoFechar} disabled={gravando}>
          Cancelar
        </Botao>
        <Botao type="submit" variante="primaria" disabled={gravando}>
          {gravando ? 'Salvando…' : 'Salvar'}
        </Botao>
      </div>
    </form>
  );
}

// ─── Configurações › Tipos de paciente e convênios ──────────────────────────────────────────

const mesAnterior = (hoje: string) => somarDias(`${hoje.slice(0, 7)}-01`, -1).slice(0, 7);
const ultimoDia = (mes: string) => {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`;
};

export function SecaoAutorizacoes() {
  const { pacientes, atendimento } = useSessao();
  const { lista } = useAutorizacoes();
  const hoje = hojeLocal();
  const usos = useMemo(
    () => (lista ? usoDasAutorizacoes(lista, pacientes, hoje) : []),
    [lista, pacientes, hoje],
  );
  const avisos = avisosDeAutorizacao(usos);
  const convenios = atendimento.convenios.filter((c) => c.tipo !== 'plataforma');
  const nomeConvenio = (id: string) => convenios.find((c) => c.id === id)?.nome ?? 'Convênio';
  const nomePaciente = (id: string) => pacientes.find((p) => p.id === id)?.nome ?? 'Paciente';
  if (!lista || !convenios.length) return null;
  return (
    <section
      aria-label="Autorizações e guias TISS"
      className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <header className="flex items-center gap-2">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
        >
          <ShieldCheck size={16} />
        </span>
        <h2 className="m-0 flex items-center gap-1.5 text-base font-semibold">
          Autorizações e guias TISS
          <Info rotulo="Sobre as autorizações e a TISS">
            As autorizações de cada paciente ficam na ficha dele, na seção Convênio. Aqui aparecem
            as que pedem atenção e a exportação do lote de guias no padrão TISS da ANS.
          </Info>
        </h2>
      </header>
      {lista.length === 0 ? (
        <p className="m-0 text-sm text-texto-suave">
          Nenhuma autorização cadastrada. Abra a ficha de um paciente de convênio, seção Convênio,
          para anotar a guia, a senha e as sessões autorizadas.
        </p>
      ) : avisos.length === 0 ? (
        <p className="m-0 text-sm text-texto-suave">
          Nenhuma autorização acabando ou vencendo agora.
        </p>
      ) : (
        <ul aria-label="Autorizações que pedem atenção" className="m-0 flex list-none flex-col p-0">
          {avisos.map((u) => (
            <li
              key={u.autorizacao.id}
              className="flex flex-col gap-0.5 border-t border-borda-suave py-2 first:border-t-0"
            >
              <span className="flex flex-wrap items-center gap-1.5 text-sm">
                <Link
                  to="/pacientes/$id"
                  params={{ id: u.autorizacao.pacienteId }}
                  search={{ secao: 'convenio' }}
                  className="font-semibold text-texto no-underline hover:text-primaria"
                >
                  {nomePaciente(u.autorizacao.pacienteId)}
                </Link>
                <span className="text-texto-suave">· {nomeConvenio(u.autorizacao.convenioId)}</span>
                <Etiqueta tom={TOM[u.situacao]}>{NOME_SITUACAO[u.situacao]}</Etiqueta>
              </span>
              <span className="text-xs text-texto-suave">{u.aviso}</span>
            </li>
          ))}
        </ul>
      )}
      <ExportarTiss usos={usos} convenios={convenios} />
    </section>
  );
}

function ExportarTiss({
  usos,
  convenios,
}: {
  usos: UsoAutorizacao[];
  convenios: {
    id: string;
    nome: string;
    registro_ans?: string | null;
    codigo_prestador?: string | null;
  }[];
}) {
  const { pacientes } = useSessao();
  const hoje = hojeLocal();
  const [convenioId, setConvenioId] = useState(convenios[0]?.id ?? '');
  const [mes, setMes] = useState(mesAnterior(hoje));
  const [lote, setLote] = useState(mesAnterior(hoje).replace('-', ''));
  const [cnes, setCnes] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  const [pronto, setPronto] = useState<string>();

  async function exportar() {
    setErros([]);
    setPronto(undefined);
    const c = convenios.find((x) => x.id === convenioId);
    if (!c || !/^\d{4}-\d{2}$/.test(mes)) return setErros(['Escolha o convênio e o mês.']);
    const p = await pedir('obterProfissional', {});
    const agora = new Date();
    const dados = {
      numeroLote: lote.trim(),
      data: hoje,
      hora: `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}:${String(agora.getSeconds()).padStart(2, '0')}`,
      registroAns: c.registro_ans ?? '',
      codigoPrestador: c.codigo_prestador ?? '',
      profissional: { nome: p?.nome ?? '', crp: p?.crp ?? '', uf: p?.uf ?? '' },
      ...(cnes.trim() ? { cnes: cnes.trim() } : {}),
      guias: guiasDoPeriodo(usos, pacientes, c.id, `${mes}-01`, ultimoDia(mes), lote.trim()),
    };
    const problemas = conferirLote(dados);
    if (problemas.length) return setErros(problemas);
    const { bytes } = montarLoteTiss(dados);
    const total = dados.guias.reduce((t, g) => t + g.valorCentavos, 0);
    await entregar(
      new File([bytes as BlobPart], `TISS ${c.nome} ${mes} lote ${dados.numeroLote}.xml`, {
        type: 'application/xml',
      }),
    );
    setPronto(
      `${dados.guias.length} ${dados.guias.length === 1 ? 'guia' : 'guias'} no lote, ${formatarReais(total)} no total.`,
    );
  }

  return (
    <div className="flex flex-col gap-3 border-t border-borda-suave pt-3">
      <h3 className="m-0 flex items-center gap-1.5 text-sm font-semibold">
        <FileCode2 size={16} aria-hidden className="text-primaria" />
        Exportar guias TISS (XML)
        <Info rotulo="Sobre o arquivo TISS">
          Um lote com uma guia de consulta para cada sessão em que o paciente veio no mês, contada
          numa autorização, no padrão TISS {VERSAO_TISS} da ANS. Confira o arquivo e envie pelo
          portal do convênio: cada operadora confere do seu jeito. Ficam de fora a guia SP-SADT, a
          assinatura digital e o recurso de glosa.
        </Info>
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <CampoEscolha
          rotulo="Convênio"
          value={convenioId}
          onChange={(e) => setConvenioId(e.target.value)}
          opcoes={convenios.map((c) => ({ valor: c.id, rotulo: c.nome }))}
        />
        <CampoTexto
          rotulo="Mês"
          type="month"
          value={mes}
          onChange={(e) => setMes(e.target.value)}
        />
        <CampoTexto
          rotulo="Número do lote"
          inputMode="numeric"
          value={lote}
          onChange={(e) => setLote(e.target.value.replace(/\D/g, '').slice(0, 12))}
          ajuda="Um número seu, diferente a cada envio (o convênio usa para responder sobre o lote)."
        />
        <CampoTexto
          rotulo="CNES (se tiver)"
          inputMode="numeric"
          value={cnes}
          onChange={(e) => setCnes(e.target.value.replace(/\D/g, '').slice(0, 7))}
          ajuda="O cadastro do consultório no CNES. Sem ele, vai 9999999, como as operadoras pedem para quem não tem."
        />
      </div>
      <Botao className="self-start" variante="primaria" onClick={() => void exportar()}>
        <FileCode2 size={16} aria-hidden />
        Conferir e exportar
      </Botao>
      {erros.length > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-1 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso"
        >
          <span className="font-semibold">Antes de exportar:</span>
          <ul className="m-0 pl-5">
            {erros.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      {pronto && (
        <p role="status" className="m-0 rounded-ui bg-sucesso-fundo p-2 text-sm text-sucesso">
          Arquivo pronto: {pronto}
        </p>
      )}
    </div>
  );
}
