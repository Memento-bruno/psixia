// Registrar e editar uma sessão. Presença e pagamento começam em branco: no app antigo a sessão
// nascia como "Faltou" e "Não paga", e esquecer de mudar virava falta e dívida que não existiam.
import { hojeLocal, lerReais, type Presenca } from '@psieasy/core';
import { Botao, CampoArea, CampoTexto, Segmentado } from '@psieasy/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { FileText, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useFicha } from '../app/ficha';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import type { DadosSessao, SessaoCompleta } from '../banco/sessoes';
import { emitirDocumento, entregar, FaltaProfissional } from '../documentos/emitir';
import type { TipoDocumento } from '../documentos/textos';
import { CabecalhoInterno, Carregando, NaoEncontrado, NOME_PRESENCA } from './comum';

type Pago = 'sim' | 'nao';

/** O que está digitado no formulário, como fica guardado no rascunho. */
type Campos = {
  data: string;
  hora: string;
  duracao: string;
  presenca: Presenca | null;
  paga: Pago | null;
  valor: string;
  evolucao: string;
  objetivo: string;
  observacoes: string;
};

/** Espera entre a última tecla e a gravação do rascunho. */
const ESPERA_RASCUNHO_MS = 600;

/** Hora local de um instante ISO, com a data quando não é hoje. */
function quando(iso: string): string {
  const d = new Date(iso);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? `hoje às ${hora}`
    : `${d.toLocaleDateString('pt-BR')} às ${hora}`;
}

const reais = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));

export function TelaSessao({ id, sessaoId }: { id: string; sessaoId?: string }) {
  const { ficha } = useFicha(id);
  if (ficha === undefined) return <Carregando />;
  if (ficha === null) return <NaoEncontrado />;
  const sessao = sessaoId ? ficha.sessoes.find((s) => s.id === sessaoId) : undefined;
  if (sessaoId && !sessao)
    return <p className="px-4 py-8 text-center text-sm text-texto-suave">Sessão não encontrada.</p>;
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: ficha.nome, link: { to: '/pacientes/$id', params: { id } } }}
        titulo={sessao ? 'Sessão' : 'Nova sessão'}
        subtitulo={ficha.codigo}
      />
      <FormSessao ficha={ficha} {...(sessao ? { sessao } : {})} />
      {sessao && <DocumentosSessao ficha={ficha} sessao={sessao} />}
    </>
  );
}

function FormSessao({ ficha, sessao }: { ficha: FichaPaciente; sessao?: SessaoCompleta }) {
  const navegar = useNavigate();
  const app = useSessao();
  // Sessão nova: mesmo horário e duração da última, valor do cadastro (ou da última).
  const ultima = ficha.sessoes[0];
  const [data, setData] = useState(sessao ? (sessao.data ?? '') : hojeLocal());
  const [hora, setHora] = useState(
    sessao ? (sessao.hora_inicio ?? '') : (ultima?.hora_inicio ?? ''),
  );
  const [duracao, setDuracao] = useState(
    String(sessao ? (sessao.duracao_min ?? '') : (ultima?.duracao_min ?? 50)),
  );
  const [presenca, setPresenca] = useState<Presenca | null>(sessao?.presenca ?? null);
  const [paga, setPaga] = useState<Pago | null>(
    sessao?.paga === undefined || sessao.paga === null ? null : sessao.paga ? 'sim' : 'nao',
  );
  const [valor, setValor] = useState(
    reais(
      sessao
        ? sessao.valor_centavos
        : (ficha.valor_sessao_centavos ?? ultima?.valor_centavos ?? null),
    ),
  );
  const [evolucao, setEvolucao] = useState(sessao?.evolucao ?? '');
  const [objetivo, setObjetivo] = useState(sessao?.objetivo ?? '');
  const [observacoes, setObservacoes] = useState(sessao?.observacoes ?? '');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);

  // Rascunho: o que está digitado vai para o banco cifrado a cada pausa, e volta se o app fechar ou
  // se bloquear antes de salvar. Some quando a sessão é salva ou o rascunho é descartado.
  const nomeRascunho = sessao ? `sessao:${sessao.id}` : `nova:${ficha.id}`;
  const campos: Campos = {
    data,
    hora,
    duracao,
    presenca,
    paga,
    valor,
    evolucao,
    objetivo,
    observacoes,
  };
  const inicial = useRef(campos);
  const pendente = useRef<Campos | null>(null);
  const encerrado = useRef(false);
  const [rascunhoLido, setRascunhoLido] = useState(false);
  const [recuperado, setRecuperado] = useState<string>();

  function preencher(c: Campos) {
    setData(c.data);
    setHora(c.hora);
    setDuracao(c.duracao);
    setPresenca(c.presenca);
    setPaga(c.paga);
    setValor(c.valor);
    setEvolucao(c.evolucao);
    setObjetivo(c.objetivo);
    setObservacoes(c.observacoes);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: lê o rascunho só ao abrir o formulário.
  useEffect(() => {
    pedir('lerRascunho', { nome: nomeRascunho })
      .then((r) => {
        if (r) {
          preencher({ ...inicial.current, ...(r.dados as Partial<Campos>) });
          setRecuperado(r.salvoEm);
        }
      })
      .catch(() => {})
      .finally(() => setRascunhoLido(true));
  }, [nomeRascunho]);

  const assinatura = JSON.stringify(campos);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `assinatura` resume todos os campos.
  useEffect(() => {
    if (!rascunhoLido || encerrado.current) return;
    const igual = assinatura === JSON.stringify(inicial.current);
    pendente.current = igual ? null : campos;
    const t = setTimeout(() => {
      pendente.current = null;
      if (encerrado.current) return;
      pedir('salvarRascunho', { nome: nomeRascunho, dados: igual ? null : campos }).catch(() => {});
    }, ESPERA_RASCUNHO_MS);
    return () => clearTimeout(t);
  }, [assinatura, rascunhoLido, nomeRascunho]);

  // Saiu da tela (voltar, trocar de aba) antes da pausa: grava na hora o que faltava.
  useEffect(
    () => () => {
      if (pendente.current && !encerrado.current)
        pedir('salvarRascunho', { nome: nomeRascunho, dados: pendente.current }).catch(() => {});
    },
    [nomeRascunho],
  );

  async function descartarRascunho() {
    preencher(inicial.current);
    setRecuperado(undefined);
    pendente.current = null;
    await pedir('salvarRascunho', { nome: nomeRascunho, dados: null });
  }

  const voltar = () => navegar({ to: '/pacientes/$id', params: { id: ficha.id } });

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (!data) e2.data = 'Escolha a data.';
    const centavos = valor.trim() ? lerReais(valor) : null;
    if (valor.trim() && centavos === null) e2.valor = 'Valor inválido. Ex.: 150,00';
    const min = duracao.trim() ? Number(duracao) : null;
    if (min !== null && !(Number.isInteger(min) && min > 0 && min <= 600))
      e2.duracao = 'Duração em minutos.';
    setErros(e2);
    if (Object.keys(e2).length) return;
    const dados: DadosSessao = {
      data,
      hora_inicio: hora || null,
      duracao_min: min,
      presenca,
      paga: paga === null ? null : paga === 'sim',
      valor_centavos: centavos,
      objetivo,
      evolucao,
      observacoes,
    };
    setGravando(true);
    try {
      if (sessao) await pedir('editarSessao', { id: sessao.id, dados });
      else await pedir('criarSessao', { pacienteId: ficha.id, dados });
      encerrado.current = true;
      pendente.current = null;
      await pedir('salvarRascunho', { nome: nomeRascunho, dados: null });
      await app.recarregar();
      await voltar();
    } finally {
      setGravando(false);
    }
  }

  async function mandarParaLixeira() {
    if (!sessao || !window.confirm('Mandar esta sessão para a lixeira?')) return;
    await pedir('arquivarSessoes', { ids: [sessao.id] });
    await app.recarregar();
    await voltar();
  }

  return (
    <form onSubmit={(e) => void salvar(e)} noValidate className="flex flex-col gap-4 px-4 py-4">
      {recuperado && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso"
        >
          <span className="flex-1">
            Rascunho recuperado ({quando(recuperado)}). Confira e salve.
          </span>
          <Botao onClick={() => void descartarRascunho()}>Descartar rascunho</Botao>
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)] gap-3">
        <CampoTexto
          rotulo="Data"
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          erro={erros.data}
        />
        <CampoTexto
          rotulo="Hora"
          type="time"
          value={hora}
          onChange={(e) => setHora(e.target.value)}
        />
        <CampoTexto
          rotulo="Minutos"
          inputMode="numeric"
          value={duracao}
          onChange={(e) => setDuracao(e.target.value)}
          erro={erros.duracao}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Presença</span>
        <Segmentado<Presenca>
          rotulo="Presença"
          valor={presenca}
          aoMudar={setPresenca}
          opcoes={(['presente', 'falta', 'falta_justificada'] as const).map((p) => ({
            valor: p,
            rotulo: p === 'falta_justificada' ? 'Justificada' : NOME_PRESENCA[p],
          }))}
        />
        {presenca === null && (
          <p className="m-0 text-xs text-texto-suave">Marque depois da sessão.</p>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-3">
        <CampoTexto
          rotulo="Valor"
          inputMode="decimal"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          erro={erros.valor}
          placeholder="150,00"
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Pagamento</span>
          <Segmentado<Pago>
            rotulo="Pagamento"
            valor={paga}
            aoMudar={setPaga}
            opcoes={[
              { valor: 'sim', rotulo: 'Paga' },
              { valor: 'nao', rotulo: 'Não paga' },
            ]}
          />
        </div>
      </div>
      <CampoArea
        rotulo="Evolução"
        value={evolucao}
        onChange={(e) => setEvolucao(e.target.value)}
        rows={6}
      />
      <CampoTexto
        rotulo="Objetivo"
        value={objetivo}
        onChange={(e) => setObjetivo(e.target.value)}
      />
      <CampoArea
        rotulo="Observações"
        value={observacoes}
        onChange={(e) => setObservacoes(e.target.value)}
        rows={2}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <Botao type="submit" variante="primaria" disabled={gravando} className="flex-1">
          {sessao ? 'Salvar sessão' : 'Registrar sessão'}
        </Botao>
        {sessao && (
          <Botao variante="perigo" onClick={() => void mandarParaLixeira()}>
            <Trash2 size={16} aria-hidden />
            Lixeira
          </Botao>
        )}
      </div>
    </form>
  );
}

/** Recibo (sessão paga) e declaração de comparecimento (paciente presente), em PDF. */
function DocumentosSessao({ ficha, sessao }: { ficha: FichaPaciente; sessao: SessaoCompleta }) {
  const [gerando, setGerando] = useState<TipoDocumento>();
  const [pronto, setPronto] = useState<{ numero: string; arquivo: File }>();
  const [erro, setErro] = useState<{ texto: string; semProfissional: boolean }>();

  async function emitir(tipo: TipoDocumento) {
    setGerando(tipo);
    setErro(undefined);
    setPronto(undefined);
    try {
      setPronto(await emitirDocumento(tipo, ficha, [sessao]));
    } catch (e) {
      setErro({ texto: (e as Error).message, semProfissional: e instanceof FaltaProfissional });
    } finally {
      setGerando(undefined);
    }
  }

  const podeRecibo = sessao.paga === true;
  const podeDeclaracao = sessao.presenca === 'presente';
  return (
    <section
      aria-label="Documentos"
      className="flex flex-col gap-3 border-t border-borda px-4 pt-4 pb-6"
    >
      <h2 className="m-0 text-sm font-semibold">Documentos</h2>
      <div className="flex flex-wrap gap-2">
        <Botao
          disabled={!podeRecibo || gerando !== undefined}
          onClick={() => void emitir('recibo')}
        >
          <FileText size={16} aria-hidden />
          {gerando === 'recibo' ? 'Gerando…' : 'Recibo'}
        </Botao>
        <Botao
          disabled={!podeDeclaracao || gerando !== undefined}
          onClick={() => void emitir('declaracao')}
        >
          <FileText size={16} aria-hidden />
          {gerando === 'declaracao' ? 'Gerando…' : 'Declaração'}
        </Botao>
      </div>
      {(!podeRecibo || !podeDeclaracao) && (
        <p className="m-0 text-xs text-texto-suave">
          {!podeRecibo && 'Recibo só de sessão paga. '}
          {!podeDeclaracao && 'Declaração só com o paciente presente. '}
          Marque e salve acima.
        </p>
      )}
      {gerando && (
        <p className="m-0 text-xs text-texto-suave" role="status">
          Na primeira vez o gerador de PDF leva alguns segundos para carregar.
        </p>
      )}
      {pronto && (
        <div className="flex flex-wrap items-center gap-2" role="status">
          <span className="text-sm">Documento nº {pronto.numero} pronto.</span>
          <Botao variante="primaria" onClick={() => void entregar(pronto.arquivo)}>
            Abrir o PDF
          </Botao>
        </div>
      )}
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro.texto}{' '}
          {erro.semProfissional && (
            <Link to="/mais/profissional" className="text-primaria">
              Preencher agora
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
