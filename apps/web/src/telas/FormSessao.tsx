// Registrar e editar uma sessão. Presença e pagamento começam em branco: no app antigo a sessão
// nascia como "Faltou" e "Não paga", e esquecer de mudar virava falta e dívida que não existiam.
import { hojeLocal, lerReais, type Presenca } from '@psixia/core';
import { Botao, CampoArea, CampoEscolha, CampoTexto, Info, Segmentado } from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { CalendarX, FileText, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { cancelarSessao } from '../app/cancelarSessao';
import { useFicha } from '../app/ficha';
import { confirmarApagar } from '../app/guarda';
import { useRascunho } from '../app/rascunho';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import { type Atendimento, TIPO_PADRAO } from '../banco/convenios';
import type { FichaPaciente } from '../banco/pacientes';
import type { DadosSessao, SessaoCompleta } from '../banco/sessoes';
import { emitirDocumento, entregar, FaltaProfissional } from '../documentos/emitir';
import type { TipoDocumento } from '../documentos/textos';
import { AcompanhamentoSessao, useAcompanhamento } from './Acompanhamento';
import { AntesDaSessao } from './AntesDaSessao';
import { MINUTOS_PADRAO, TempoDaSessao, useCronometro } from './Cronometro';
import { AvisoRascunho, CabecalhoInterno, Carregando, NaoEncontrado, NOME_PRESENCA } from './comum';
import { AnotacoesDestacadas, AvisoDestaque, BotaoDestacar, useDestaque } from './Destacar';
import { EvolucaoEstruturada } from './EvolucaoEstruturada';
import { IANoRegistro } from './IA';
import { LembrarNoWhatsApp, lembravel } from './LembrarWhatsApp';
import { CamposOnline } from './SessaoOnline';
import {
  PainelTranscricao,
  TranscricaoAntiga,
  TranscricaoCompacta,
  useTranscricao,
} from './Transcricao';

export type Pago = 'sim' | 'nao';

/** O que está digitado no formulário, como fica guardado no rascunho. */
export type Campos = {
  data: string;
  hora: string;
  duracao: string;
  presenca: Presenca | null;
  paga: Pago | null;
  valor: string;
  evolucao: string;
  objetivo: string;
  observacoes: string;
  /**
   * Por onde veio a sessão: `c:<id do convênio>` ou `t:<id do tipo>` (sem convênio). Começa com o
   * do paciente; trocar vale só para esta sessão.
   */
  origem: string;
  /** Sessão por vídeo, o link colado à mão (o do Meet vem do Google) e o convite por e-mail. */
  online?: boolean;
  link?: string;
  convite?: boolean;
  /** O dia em que o dinheiro entrou (`AAAA-MM-DD`); vazio = hoje, ao marcar paga (grupo fiscal). */
  pagoEm?: string;
};

/** O tipo e o convênio gravados viram o valor da lista "Tipo de atendimento". */
export const codificarOrigem = (tipo: string | null, convenio: string | null) =>
  convenio ? `c:${convenio}` : `t:${tipo ?? TIPO_PADRAO}`;

export function decodificarOrigem(
  origem: string,
  a: Atendimento,
): { tipo: string; convenio_id: string | null } {
  if (origem.startsWith('c:')) {
    const id = origem.slice(2);
    const c = a.convenios.find((x) => x.id === id);
    if (c) return { tipo: c.tipo, convenio_id: id };
  }
  return { tipo: origem.startsWith('t:') ? origem.slice(2) : TIPO_PADRAO, convenio_id: null };
}

/** Sempre à mostra (pedido do Bruno, 29/10), mesmo sem convênio cadastrado. */
export function CampoOrigemSessao({
  valor,
  aoMudar,
  erro,
}: {
  valor: string;
  aoMudar: (v: string) => void;
  erro?: string | undefined;
}) {
  const { tipos, convenios } = useSessao().atendimento;
  const opcoes = tipos.flatMap((t) => {
    if (!t.cadastro) return [{ valor: `t:${t.id}`, rotulo: t.nome }];
    const doTipo = convenios.filter((c) => c.tipo === t.id);
    return [
      ...doTipo.map((c) => ({ valor: `c:${c.id}`, rotulo: `${t.nome} · ${c.nome}` })),
      { valor: `t:${t.id}`, rotulo: doTipo.length ? `${t.nome} · outra` : t.nome },
    ];
  });
  if (!opcoes.some((o) => o.valor === valor)) opcoes.push({ valor, rotulo: 'Cadastro apagado' });
  return (
    <CampoEscolha
      rotulo="Tipo de atendimento"
      value={valor}
      onChange={(e) => aoMudar(e.target.value)}
      erro={erro}
      ajuda={
        convenios.length
          ? 'Vem o do paciente; trocar aqui vale só para esta sessão.'
          : 'Vem o do paciente. Convênios e plataformas se cadastram em Configurações › Tipos de paciente e convênios.'
      }
      opcoes={opcoes}
    />
  );
}

export const reais = (c: number | null) =>
  c === null ? '' : (c / 100).toFixed(2).replace('.', ',');

export function TelaSessao({
  id,
  sessaoId,
  inicial,
}: {
  id: string;
  sessaoId?: string;
  /** Sessão nova vinda da Agenda: o dia e a hora escolhidos na grade. */
  inicial?: { data?: string; hora?: string };
}) {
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
      {/* Sessão ainda por acontecer: o que relembrar antes de atender (06/11). */}
      {sessao && sessao.presenca === null && (
        <div className="px-4 pt-4 lg:px-6">
          <AntesDaSessao pacienteId={ficha.id} ficha={ficha} />
        </div>
      )}
      <FormSessao ficha={ficha} {...(sessao ? { sessao } : { inicial })} />
      {sessao && <DocumentosSessao ficha={ficha} sessao={sessao} />}
    </>
  );
}

/**
 * Os campos de uma sessão (nova ou existente), com rascunho e validação: usado na tela da sessão
 * e no "Nova sessão" da ficha. `gravar` devolve `true` quando salvou.
 */
/**
 * Nada que a psicóloga preencheu: só a data, a hora, a duração e o valor que já vêm prontos. Uma
 * sessão assim não é registrada (relatório de usabilidade, item 5: virava sessão fantasma, com
 * "Presença não marcada", e distorcia receita e presença).
 */
export function sessaoVazia(c: Campos): boolean {
  return (
    c.presenca === null &&
    c.paga === null &&
    !c.online &&
    !c.evolucao.trim() &&
    !c.objetivo.trim() &&
    !c.observacoes.trim()
  );
}

export const AVISO_SESSAO_VAZIA =
  'Nada preenchido ainda. Escreva a evolução ou marque se o paciente veio, faltou ou justificou.';

/** Hora e minuto de agora, no fuso deste aparelho. */
function horaAgora(agora = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(agora.getHours())}:${p(agora.getMinutes())}`;
}

export function useCamposSessao(
  ficha: FichaPaciente,
  sessao?: SessaoCompleta,
  inicial?: { data?: string; hora?: string },
  /** "Agendar nova sessão": sem rascunho (não mistura com o da sessão nova que está sendo escrita). */
  semRascunho = false,
) {
  const app = useSessao();
  // Sessão nova: a hora de agora no relógio deste aparelho (pedido do Bruno, 29/10), a duração
  // da última e o valor do cadastro (ou da última).
  const ultima = ficha.sessoes[0];
  const comeco = (): Campos => ({
    data: sessao ? (sessao.data ?? '') : (inicial?.data ?? hojeLocal()),
    hora: sessao ? (sessao.hora_inicio ?? '') : (inicial?.hora ?? horaAgora()),
    duracao: String(sessao ? (sessao.duracao_min ?? '') : (ultima?.duracao_min ?? 50)),
    presenca: sessao?.presenca ?? null,
    paga: sessao?.paga === undefined || sessao.paga === null ? null : sessao.paga ? 'sim' : 'nao',
    valor: reais(
      sessao
        ? sessao.valor_centavos
        : (ficha.valor_sessao_centavos ?? ultima?.valor_centavos ?? null),
    ),
    evolucao: sessao?.evolucao ?? '',
    objetivo: sessao?.objetivo ?? '',
    observacoes: sessao?.observacoes ?? '',
    origem: sessao?.tipo
      ? codificarOrigem(sessao.tipo, sessao.convenio_id ?? null)
      : codificarOrigem(ficha.tipo ?? null, ficha.convenio_id ?? null),
    online: sessao?.online ?? false,
    link: sessao?.link_reuniao ?? '',
    convite: !!sessao?.convite_email,
    pagoEm: sessao?.pago_em ?? '',
  });
  const [campos, setCampos] = useState<Campos>(comeco);
  // O que veio do banco: serve para saber se há mudança sem salvar.
  const [base] = useState(campos);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);
  const rascunho = useRascunho(
    sessao ? `sessao:${sessao.id}` : `nova:${ficha.id}`,
    campos,
    setCampos,
    !semRascunho,
  );
  const mudar =
    <K extends keyof Campos>(k: K) =>
    (v: Campos[K]) =>
      setCampos((c) => ({ ...c, [k]: v }));

  /**
   * Valida e grava. `continuar`: o formulário fica aberto e volta ao começo (na ficha). Devolve o id
   * da sessão gravada (ou `false`).
   */
  async function gravar(continuar = false): Promise<string | false> {
    const { data, hora, duracao, presenca, paga, valor, evolucao, objetivo, observacoes, origem } =
      campos;
    const e2: Record<string, string> = {};
    if (!data) e2.data = 'Escolha a data.';
    const centavos = valor.trim() ? lerReais(valor) : null;
    if (valor.trim() && centavos === null) e2.valor = 'Valor inválido. Ex.: 150,00';
    const min = duracao.trim() ? Number(duracao) : null;
    if (min !== null && !(Number.isInteger(min) && min > 0 && min <= 600))
      e2.duracao = 'Duração em minutos.';
    const link = campos.online ? (campos.link ?? '').trim() : '';
    if (link && !/^https:\/\/\S+$/.test(link))
      e2.link = 'Cole o link inteiro, começando com https://';
    if (campos.online && campos.convite && !ficha.email) e2.convite = 'O paciente está sem e-mail.';
    setErros(e2);
    if (Object.keys(e2).length) return false;
    const dados: DadosSessao = {
      data,
      hora_inicio: hora || null,
      duracao_min: min,
      presenca,
      paga: paga === null ? null : paga === 'sim',
      // Vazio: mantém a data que já tinha, ou hoje ao marcar paga agora.
      ...(paga === 'sim' && campos.pagoEm ? { pago_em: campos.pagoEm } : {}),
      valor_centavos: centavos,
      objetivo,
      evolucao,
      observacoes,
      // Rascunho de antes deste campo não tem `origem`: vale a do paciente.
      ...decodificarOrigem(origem ?? comeco().origem, app.atendimento),
      online: !!campos.online,
      // Campo vazio numa sessão que já tem o link do Meet: fica o do Google.
      link_reuniao: link || (campos.online ? (sessao?.link_reuniao ?? null) : null),
      convite_email: campos.online && campos.convite ? ficha.email : null,
    };
    setGravando(true);
    try {
      let id = sessao?.id;
      if (id) await pedir('editarSessao', { id, dados });
      else id = await pedir('criarSessao', { pacienteId: ficha.id, dados });
      if (continuar) {
        // A próxima sessão nova começa com o horário e o valor desta.
        const nova: Campos = {
          ...comeco(),
          hora,
          duracao,
          valor,
        };
        await rascunho.salvo(nova);
        setCampos(nova);
      } else await rascunho.salvo();
      await app.recarregar();
      return id;
    } finally {
      setGravando(false);
    }
  }

  const mudou = JSON.stringify(campos) !== JSON.stringify(base);
  return { campos, mudar, erros, gravando, rascunho, gravar, mudou };
}

function FormSessao({
  ficha,
  sessao,
  inicial,
}: {
  ficha: FichaPaciente;
  sessao?: SessaoCompleta;
  inicial?: { data?: string; hora?: string } | undefined;
}) {
  const navegar = useNavigate();
  const app = useSessao();
  const { campos, mudar, erros, gravando, rascunho, gravar } = useCamposSessao(
    ficha,
    sessao,
    inicial,
  );
  const { data, hora, duracao, presenca, paga, valor, evolucao, objetivo, observacoes } = campos;
  const setData = mudar('data');
  const setHora = mudar('hora');
  const setDuracao = mudar('duracao');
  const setPresenca = mudar('presenca');
  const setPaga = mudar('paga');
  const setValor = mudar('valor');
  const setEvolucao = mudar('evolucao');
  const setObjetivo = mudar('objetivo');
  const setObservacoes = mudar('observacoes');

  const voltar = () => navegar({ to: '/pacientes/$id', params: { id: ficha.id } });
  const { destaque, abrir, fechar } = useDestaque();
  const cronometro = useCronometro(ficha.id);
  const minutos = Number(duracao) || MINUTOS_PADRAO;
  const transcricao = useTranscricao({
    online: !!campos.online,
    texto: evolucao,
    aoMudar: setEvolucao,
  });
  const acompanhamento = useAcompanhamento(ficha.id, sessao?.id);

  async function salvar(e?: FormEvent) {
    e?.preventDefault();
    const id = await gravar();
    if (!id) return;
    await acompanhamento.gravar(id);
    transcricao.zerar();
    fechar();
    if (!sessao) cronometro.zerar();
    await voltar();
  }

  async function cancelar() {
    if (!sessao || !(await cancelarSessao(sessao, ficha.nome))) return;
    await app.recarregar();
    await voltar();
  }

  async function mandarParaLixeira() {
    if (!sessao) return;
    const ok = await confirmarApagar('Mandar esta sessão para a lixeira?', {
      sessaoIds: [sessao.id],
    });
    if (!ok) return;
    await pedir('arquivarSessoes', { ids: [sessao.id] });
    await app.recarregar();
    await voltar();
  }

  return (
    <form
      onSubmit={(e) => void salvar(e)}
      noValidate
      className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6"
    >
      <AvisoRascunho rascunho={rascunho} />
      {(!sessao || !destaque) && (
        <div className="flex flex-wrap items-center gap-2 rounded-ui bg-info-fundo px-3 py-2">
          <span className="min-w-40 flex-1 text-sm text-texto">
            Na chamada de vídeo? Deixe só as anotações à vista.
          </span>
          {!sessao && <TempoDaSessao cronometro={cronometro} minutos={minutos} />}
          {!destaque && <BotaoDestacar aoTocar={() => void abrir()} />}
        </div>
      )}
      <AvisoDestaque destaque={destaque} />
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
      {sessao && !sessao.online && ficha.celular_e164 && lembravel(sessao) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-40 flex-1 text-sm text-texto-suave">
            Sessão marcada. Quer lembrar o paciente?
          </span>
          <LembrarNoWhatsApp
            paciente={{ id: ficha.id, nome: ficha.nome, celular: ficha.celular_e164 }}
            sessao={sessao}
          />
        </div>
      )}
      <CamposOnline ficha={ficha} campos={campos} mudar={mudar} erros={erros} sessao={sessao} />
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          Presença
          <Info rotulo="Sobre a presença">
            Marque depois da sessão. Sem presença marcada, a sessão não entra nas contas.
          </Info>
        </span>
        <Segmentado<Presenca>
          rotulo="Presença"
          valor={presenca}
          aoMudar={setPresenca}
          opcoes={(['presente', 'falta', 'falta_justificada'] as const).map((p) => ({
            valor: p,
            rotulo: p === 'falta_justificada' ? 'Justificada' : NOME_PRESENCA[p],
          }))}
        />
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
      {paga === 'sim' && (
        <CampoTexto
          rotulo="Pago em"
          type="date"
          max={hojeLocal()}
          value={campos.pagoEm ?? ''}
          onChange={(e) => mudar('pagoEm')(e.target.value)}
          ajuda="O dia em que o dinheiro entrou: é a data do recibo no Receita Saúde. Vazio = hoje."
          className="sm:max-w-56"
        />
      )}
      <CampoOrigemSessao
        valor={campos.origem ?? codificarOrigem(ficha.tipo ?? null, ficha.convenio_id ?? null)}
        aoMudar={mudar('origem')}
      />
      <CampoArea
        rotulo="Evolução"
        value={evolucao}
        onChange={(e) => setEvolucao(e.target.value)}
        rows={6}
      />
      <PainelTranscricao t={transcricao} />
      <IANoRegistro texto={evolucao} aoUsar={setEvolucao} />
      <EvolucaoEstruturada
        texto={evolucao}
        objetivo={objetivo}
        observacoes={observacoes}
        aoUsar={setEvolucao}
      />
      <TranscricaoAntiga
        sessao={sessao}
        aoUsar={(t) => setEvolucao(`${evolucao.trimEnd()}${evolucao.trim() ? '\n\n' : ''}${t}`)}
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
      <AcompanhamentoSessao a={acompanhamento} />
      <div className="mt-2 flex flex-wrap gap-2">
        <Botao type="submit" variante="primaria" disabled={gravando} className="flex-1">
          {sessao ? 'Salvar sessão' : 'Registrar sessão'}
        </Botao>
        {/* Agendada (presença a marcar): cancelar libera o horário e tira o evento da agenda. */}
        {sessao && sessao.presenca === null && (
          <Botao variante="perigo" onClick={() => void cancelar()}>
            <CalendarX size={16} aria-hidden />
            Cancelar sessão
          </Botao>
        )}
        {sessao && sessao.presenca !== null && (
          <Botao variante="perigo" onClick={() => void mandarParaLixeira()}>
            <Trash2 size={16} aria-hidden />
            Lixeira
          </Botao>
        )}
      </div>
      <AnotacoesDestacadas
        destaque={destaque}
        nome={ficha.nome}
        presenca={presenca}
        aoMudarPresenca={setPresenca}
        texto={evolucao}
        aoMudarTexto={setEvolucao}
        gravando={gravando}
        rotuloRegistrar={sessao ? 'Salvar' : 'Registrar'}
        aoRegistrar={() => void salvar()}
        aoFechar={fechar}
        transcricao={<TranscricaoCompacta t={transcricao} tela={destaque?.tipo === 'tela'} />}
        {...(sessao
          ? {}
          : { tempo: <TempoDaSessao cronometro={cronometro} minutos={minutos} compacto /> })}
      />
    </form>
  );
}

/** Recibo (sessão paga) e declaração de comparecimento (paciente presente), em PDF. */
export function DocumentosSessao({
  ficha,
  sessao,
}: {
  ficha: FichaPaciente;
  sessao: SessaoCompleta;
}) {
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
      <div className="flex items-center gap-1.5">
        <h2 className="m-0 text-sm font-semibold">Documentos</h2>
        {(!podeRecibo || !podeDeclaracao) && (
          <Info rotulo="Por que o documento não está disponível">
            {!podeRecibo && 'Recibo só de sessão paga. '}
            {!podeDeclaracao && 'Declaração só com o paciente presente. '}
            Marque e salve acima.
          </Info>
        )}
      </div>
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
            <Link to="/configuracoes/profissional" className="text-primaria">
              Preencher agora
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
