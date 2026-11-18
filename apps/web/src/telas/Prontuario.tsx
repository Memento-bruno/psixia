// Anamnese, histórico médico/psicológico e os formulários da psicóloga: as perguntas vêm do banco
// (cada tipo de campo com o seu jeito de responder), com rascunho guardado enquanto se digita,
// seções que abrem e fecham, campos sensíveis escondidos até um toque e as respostas de campos
// arquivados mantidas à parte.
import { dataBr } from '@psixia/core';
import { Botao, CampoArea, CampoTexto, Etiqueta, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { Eye, FileDown, FileText, PenLine, Plus, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { useRascunho } from '../app/rascunho';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import {
  type CampoFormulario,
  type Formulario,
  type Medicamento,
  type QualModelo,
  textoDoValor,
  type ValorCampo,
} from '../banco/formularios';
import { emitirRelatorio, entregar, FaltaProfissional } from '../documentos/emitir';
import { AvisoRascunho, Carregando, IconeAlerta } from './comum';

type Valores = Record<string, ValorCampo>;
type SimNao = 'sim' | 'nao';

const VAZIO: ValorCampo = { texto: null, sim: null };

export const preenchido = (v: ValorCampo | undefined) =>
  !!v &&
  (v.sim !== null ||
    (v.texto ?? '').trim() !== '' ||
    (v.numero ?? null) !== null ||
    !!v.data ||
    (v.lista?.length ?? 0) > 0 ||
    (v.medicamentos?.length ?? 0) > 0);

export const nomeDoBotao = (tipo: string) =>
  tipo === 'anamnese' ? 'anamnese' : tipo === 'historico' ? 'histórico' : 'formulário';

type Secao = Formulario['secoes'][number];

const respondiveis = (campos: CampoFormulario[]) => campos.filter((c) => c.tipo !== 'instrucao');

/**
 * Abre lendo, como um prontuário: só o que foi respondido. Cada parte tem o seu "Editar" e
 * "Salvar"; formulário ainda vazio (ou com rascunho a recuperar) já abre todo para preencher.
 * À esquerda, as partes com o quanto já foi preenchido, o relatório em PDF e o editor de campos.
 */
export function FormularioClinico({
  pacienteId,
  modelo,
  aoSalvar,
}: {
  pacienteId: string;
  modelo: QualModelo;
  aoSalvar?: () => void;
}) {
  const app = useSessao();
  const [form, setForm] = useState<Formulario>();
  const [valores, setValores] = useState<Valores>({});
  const [salvos, setSalvos] = useState<Valores>({});
  const [gravando, setGravando] = useState(false);
  const [salvoEm, setSalvoEm] = useState<string>();
  /** Partes abertas para editar; `tudo` abre todas. */
  const [editando, setEditando] = useState<Set<string> | 'tudo'>(new Set());
  const [verPdf, setVerPdf] = useState(false);

  useEffect(() => {
    setForm(undefined);
    pedir('obterFormulario', { pacienteId, modelo }).then((f) => {
      setValores(f.valores);
      setSalvos(f.valores);
      setEditando(Object.values(f.valores).some(preenchido) ? new Set() : 'tudo');
      setForm(f);
    });
  }, [pacienteId, modelo]);

  const rascunho = useRascunho(`${modelo}:${pacienteId}`, valores, setValores, form !== undefined);
  useEffect(() => {
    if (rascunho.recuperado !== undefined) setEditando('tudo');
  }, [rascunho.recuperado]);

  if (!form) return <Carregando />;

  const valor = (id: string) => valores[id] ?? VAZIO;
  const mudar = (id: string, v: Partial<ValorCampo>) => {
    setSalvoEm(undefined);
    setValores((atual) => ({ ...atual, [id]: { ...(atual[id] ?? VAZIO), ...v } }));
  };
  const emEdicao = (id: string) => editando === 'tudo' || editando.has(id);
  const abrir = (id: string) => setEditando((e) => (e === 'tudo' ? e : new Set([...e, id])));
  const fechar = (id: string) =>
    setEditando((e) => {
      if (e === 'tudo') return e;
      const n = new Set(e);
      n.delete(id);
      return n;
    });

  async function salvar(depois: () => void) {
    setGravando(true);
    try {
      await pedir('salvarFormulario', { pacienteId, modelo, valores });
      await rascunho.salvo(valores);
      setSalvos(valores);
      setSalvoEm(new Date().toISOString());
      depois();
      await app.recarregar();
      aoSalvar?.();
    } finally {
      setGravando(false);
    }
  }

  function cancelar(secao: Secao) {
    setValores((atual) => {
      const n = { ...atual };
      for (const c of secao.campos) {
        if (salvos[c.id]) n[c.id] = salvos[c.id] as ValorCampo;
        else delete n[c.id];
      }
      return n;
    });
    fechar(secao.id);
  }

  const preenchidos = (campos: CampoFormulario[]) =>
    respondiveis(campos).filter((c) => preenchido(valor(c.id))).length;
  const nome = nomeDoBotao(form.tipo);
  const alertas = form.secoes
    .flatMap((s) => s.campos)
    .filter(
      (c) =>
        c.alerta && (valor(c.id).sim === true || (c.tipo !== 'sim_nao' && preenchido(valor(c.id)))),
    );
  const temSalvo = !!form.preenchidoEm || Object.values(salvos).some(preenchido);
  const temSensivel = [...form.secoes.flatMap((s) => s.campos), ...form.arquivados].some(
    (c) => c.sensivel && preenchido(valor(c.id)),
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
      <aside className="flex flex-col gap-1 lg:sticky lg:top-3 lg:rounded-2xl lg:border lg:border-borda lg:bg-superficie-elevada lg:p-3">
        <span className="hidden px-2 pb-1 text-xs font-semibold tracking-wide text-texto-suave uppercase lg:block">
          Partes{' '}
          {form.tipo === 'anamnese'
            ? 'da anamnese'
            : form.tipo === 'historico'
              ? 'do histórico'
              : 'do formulário'}
        </span>
        <nav aria-label="Partes do formulário" className="hidden flex-col gap-1 lg:flex">
          {form.secoes.map((secao) => {
            const feito = preenchidos(secao.campos);
            const total = respondiveis(secao.campos).length;
            return (
              <a
                key={secao.id}
                href={`#parte-${secao.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  document
                    .getElementById(`parte-${secao.id}`)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="flex flex-col gap-1.5 rounded-ui px-2 py-2 text-texto no-underline hover:bg-superficie"
              >
                <span className="flex items-baseline gap-2 text-sm font-medium">
                  <span className="flex-1">{secao.titulo}</span>
                  <span className="text-xs font-normal text-texto-suave">
                    {feito} de {total}
                  </span>
                </span>
                <span className="h-1 overflow-hidden rounded-full bg-borda">
                  <span
                    className={`block h-full rounded-full ${feito === total && total > 0 ? 'bg-sucesso' : 'bg-primaria'}`}
                    style={{ width: `${total ? (feito / total) * 100 : 0}%` }}
                  />
                </span>
              </a>
            );
          })}
        </nav>
        <div className="flex flex-wrap gap-2 lg:mt-2 lg:flex-col lg:border-t lg:border-borda-suave lg:pt-3">
          {/* Sempre à vista: o histórico importado do app antigo não tem data de preenchimento,
              e antes o botão sumia por isso. Sem nada salvo, fica desligado. */}
          <Botao
            type="button"
            onClick={() => setVerPdf((v) => !v)}
            aria-expanded={verPdf}
            disabled={!temSalvo}
            title={temSalvo ? undefined : `Salve o ${nome} para gerar o PDF`}
          >
            <FileDown size={16} aria-hidden />
            Relatório em PDF
          </Botao>
          <Link
            to="/configuracoes/formularios/$id"
            params={{ id: form.modeloId }}
            className={estiloBotao()}
          >
            <PenLine size={16} aria-hidden />
            Personalizar formulário
          </Link>
          <Info rotulo="Sobre personalizar o formulário">
            Incluir, renomear ou arquivar perguntas. As respostas antigas ficam guardadas.
          </Info>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col gap-3">
        <AvisoRascunho rascunho={rascunho} />
        <div className="flex flex-wrap items-center gap-3 text-xs text-texto-suave">
          <span className="flex-1" role="status">
            {salvoEm
              ? 'Salvo.'
              : form.preenchidoEm
                ? `Atualizado em ${dataBr(form.preenchidoEm)}`
                : temSalvo
                  ? 'Preenchido, sem data (veio da versão antiga).'
                  : 'Ainda não preenchido.'}
          </span>
          {editando === 'tudo' ? (
            Object.values(salvos).some(preenchido) && (
              <Botao
                type="button"
                onClick={() => {
                  setValores(salvos);
                  setEditando(new Set());
                }}
              >
                Só ler
              </Botao>
            )
          ) : (
            <Botao type="button" onClick={() => setEditando('tudo')}>
              <PenLine size={16} aria-hidden />
              Editar tudo
            </Botao>
          )}
        </div>
        {verPdf && temSalvo && (
          <RelatorioPdf
            pacienteId={pacienteId}
            modelo={modelo}
            temSensivel={temSensivel}
            mudouSemSalvar={!salvoEm && rascunho.recuperado !== undefined}
          />
        )}
        {alertas.length > 0 && (
          <section
            aria-label="Alertas"
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-borda bg-superficie-elevada px-4 py-3"
          >
            <h3 className="m-0 mr-1 text-sm font-semibold">Alertas</h3>
            {alertas.map((c) => (
              <Etiqueta key={c.id} tom="info">
                <IconeAlerta alerta={c.alerta ?? ''} />
                {c.rotulo}
              </Etiqueta>
            ))}
            <span className="ml-auto text-xs text-texto-suave">
              Aparecem também no alto da ficha
            </span>
          </section>
        )}
        {form.secoes.length === 0 && (
          <p className="m-0 text-sm text-texto-suave">
            Este formulário ainda não tem perguntas. Monte em Configurações › Formulários.
          </p>
        )}
        {form.secoes.map((secao) => {
          const feito = preenchidos(secao.campos);
          const total = respondiveis(secao.campos).length;
          const edita = emEdicao(secao.id);
          // A pergunta condicional some só quando está vazia: com resposta gravada (o app antigo
          // mostrava o texto qualquer que fosse o sim/não), é registro clínico e aparece sempre.
          const visiveis = secao.campos.filter(
            (c) =>
              !c.mostrarSe ||
              valor(c.mostrarSe).sim === true ||
              preenchido(salvos[c.id] ?? VAZIO) ||
              preenchido(valor(c.id)),
          );
          const respondidos = visiveis.filter(
            (c) => c.tipo !== 'instrucao' && preenchido(salvos[c.id] ?? VAZIO),
          );
          return (
            <section
              key={secao.id}
              id={`parte-${secao.id}`}
              aria-label={secao.titulo}
              className={`flex scroll-mt-3 flex-col gap-3 rounded-2xl bg-superficie-elevada p-4 md:p-5 ${edita && editando !== 'tudo' ? 'border-2 border-primaria' : 'border border-borda'}`}
            >
              <header className="flex items-center gap-2">
                <h3 className="m-0 flex-1 text-base font-semibold">{secao.titulo}</h3>
                <Etiqueta
                  tom={feito === total && total > 0 ? 'sucesso' : feito === 0 ? 'neutro' : 'aviso'}
                >
                  {feito === total && total > 0 ? 'Completo' : `${feito} de ${total}`}
                </Etiqueta>
                {!edita && (
                  <button
                    type="button"
                    onClick={() => abrir(secao.id)}
                    aria-label={`Editar ${secao.titulo}`}
                    className={estiloBotao({ variante: 'link', tamanho: 'pequeno' })}
                  >
                    <PenLine size={14} aria-hidden />
                    Editar
                  </button>
                )}
              </header>
              {edita ? (
                <div className="grid gap-3 lg:grid-cols-2">
                  {visiveis.map((c) => {
                    const largo =
                      c.tipo === 'instrucao' ||
                      c.tipo === 'lista_medicamentos' ||
                      c.tipo === 'escala' ||
                      c.chave === 'plano_terapia';
                    return (
                      <div key={c.id} className={largo ? 'lg:col-span-2' : ''}>
                        <Sensivel
                          ativo={c.sensivel}
                          rotulo={c.rotulo}
                          temValor={preenchido(valor(c.id))}
                        >
                          <CampoResposta
                            campo={c}
                            valor={valor(c.id)}
                            aoMudar={(v) => mudar(c.id, v)}
                          />
                        </Sensivel>
                      </div>
                    );
                  })}
                  {editando !== 'tudo' && (
                    <div className="flex justify-end gap-2 lg:col-span-2">
                      <Botao type="button" onClick={() => cancelar(secao)} disabled={gravando}>
                        Cancelar
                      </Botao>
                      <Botao
                        type="button"
                        variante="primaria"
                        disabled={gravando}
                        onClick={() => void salvar(() => fechar(secao.id))}
                      >
                        {gravando ? 'Salvando…' : 'Salvar esta parte'}
                      </Botao>
                    </div>
                  )}
                </div>
              ) : respondidos.length === 0 ? (
                <p className="m-0 text-sm text-texto-suave">
                  Nada preenchido ainda.{' '}
                  <button
                    type="button"
                    onClick={() => abrir(secao.id)}
                    className="font-semibold text-primaria"
                  >
                    Preencher
                  </button>
                </p>
              ) : (
                <>
                  <dl className="m-0 grid gap-x-6 gap-y-3 lg:grid-cols-2">
                    {respondidos.map((c) => (
                      <div
                        key={c.id}
                        className={`min-w-0 ${c.tipo === 'lista_medicamentos' || c.chave === 'plano_terapia' || c.tipo === 'texto_longo' ? 'lg:col-span-2' : ''}`}
                      >
                        <dt className="flex items-center gap-1 text-xs text-texto-suave">
                          {c.alerta && <IconeAlerta alerta={c.alerta} tamanho={12} />}
                          {c.rotulo}
                        </dt>
                        <dd className="m-0 mt-0.5 text-sm whitespace-pre-wrap break-words">
                          <Sensivel ativo={c.sensivel} rotulo={c.rotulo} temValor>
                            {textoDoValor(c, salvos[c.id] ?? VAZIO)}
                          </Sensivel>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {total - feito > 0 && (
                    <button
                      type="button"
                      onClick={() => abrir(secao.id)}
                      className="w-fit text-sm font-semibold text-primaria"
                    >
                      Preencher{' '}
                      {total - feito === 1
                        ? 'o campo que falta'
                        : `os ${total - feito} campos que faltam`}
                    </button>
                  )}
                </>
              )}
            </section>
          );
        })}
        {form.arquivados.length > 0 && (
          <details className="rounded-2xl border border-dashed border-borda bg-superficie-elevada">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-texto-suave">
              Campos arquivados com resposta ({form.arquivados.length})
            </summary>
            <dl className="m-0 flex flex-col gap-3 border-t border-borda px-4 py-3">
              <p className="m-0 text-xs text-texto-suave">
                Estas perguntas saíram do formulário, mas as respostas continuam guardadas. Para
                trazê-las de volta, restaure o campo em Configurações › Formulários.
              </p>
              {form.arquivados.map((c) => (
                <div key={c.id}>
                  <dt className="text-xs text-texto-suave">{c.rotulo}</dt>
                  <dd className="m-0 text-sm whitespace-pre-wrap">
                    <Sensivel ativo={c.sensivel} rotulo={c.rotulo} temValor>
                      {textoDoValor(c, valor(c.id))}
                    </Sensivel>
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        )}
        {editando === 'tudo' && form.secoes.length > 0 && (
          <div className="sticky bottom-[calc(var(--barra-baixo)+0.75rem)] z-10 flex items-center gap-3 rounded-2xl border border-borda bg-superficie-elevada/95 px-4 py-3 shadow-lg backdrop-blur">
            <span className="flex-1">
              <Info rotulo="Sobre o rascunho">
                O rascunho é guardado sozinho enquanto você escreve.
              </Info>
            </span>
            <Botao
              type="button"
              variante="primaria"
              disabled={gravando}
              onClick={() =>
                void salvar(() =>
                  setEditando(Object.values(valores).some(preenchido) ? new Set() : 'tudo'),
                )
              }
            >
              {gravando ? 'Salvando…' : `Salvar ${nome}`}
            </Botao>
          </div>
        )}
      </div>
    </div>
  );
}

/** Relatório do formulário em PDF, com o que já está salvo, na ordem do formulário. */
export function RelatorioPdf({
  pacienteId,
  modelo,
  temSensivel,
  mudouSemSalvar,
  aoEmitir,
}: {
  pacienteId: string;
  modelo: QualModelo;
  temSensivel: boolean;
  mudouSemSalvar: boolean;
  aoEmitir?: () => void;
}) {
  const [soRespondidas, setSoRespondidas] = useState(true);
  const [incluirSensiveis, setIncluirSensiveis] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [pronto, setPronto] = useState<{
    numero: string;
    arquivo: File;
    sensiveisOmitidos: number;
  }>();
  const [erro, setErro] = useState<{ texto: string; semProfissional: boolean }>();

  async function gerar() {
    setGerando(true);
    setErro(undefined);
    setPronto(undefined);
    try {
      setPronto(await emitirRelatorio(pacienteId, modelo, { soRespondidas, incluirSensiveis }));
      aoEmitir?.();
    } catch (e) {
      setErro({ texto: (e as Error).message, semProfissional: e instanceof FaltaProfissional });
    } finally {
      setGerando(false);
    }
  }

  return (
    <section
      aria-label="Relatório em PDF"
      className="mt-2 flex flex-col gap-2 rounded-ui border border-borda p-3"
    >
      <div className="flex items-center gap-1.5">
        <h2 className="m-0 text-sm font-semibold">Relatório em PDF</h2>
        <Info rotulo="Sobre o relatório em PDF">
          Sai com o que está salvo, na ordem do formulário. Para mudar a ordem, use Configurações ›
          Formulários.
        </Info>
      </div>
      {mudouSemSalvar && (
        <p className="m-0 text-xs text-aviso">Salve antes as mudanças desta tela.</p>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={soRespondidas}
          onChange={(e) => setSoRespondidas(e.target.checked)}
        />
        Só as perguntas respondidas
      </label>
      {temSensivel && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={incluirSensiveis}
            onChange={(e) => setIncluirSensiveis(e.target.checked)}
          />
          Incluir os campos sensíveis
        </label>
      )}
      <Botao type="button" className="w-fit" disabled={gerando} onClick={() => void gerar()}>
        <FileText size={16} aria-hidden />
        {gerando ? 'Gerando…' : 'Gerar relatório'}
      </Botao>
      {gerando && (
        <p className="m-0 text-xs text-texto-suave" role="status">
          Na primeira vez o gerador de PDF leva alguns segundos para carregar.
        </p>
      )}
      {pronto && (
        <div className="flex flex-wrap items-center gap-2" role="status">
          <span className="text-sm">
            Relatório nº {pronto.numero} pronto.
            {pronto.sensiveisOmitidos > 0 &&
              ` ${pronto.sensiveisOmitidos} campo(s) sensível(is) ficaram de fora.`}
          </span>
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

/** Campo sensível: borrado até um toque (plano §6.2), e volta a esconder ao sair da tela. */
function Sensivel({
  ativo,
  rotulo,
  temValor,
  children,
}: {
  ativo: boolean;
  rotulo: string;
  temValor: boolean;
  children: ReactNode;
}) {
  const [visivel, setVisivel] = useState(false);
  if (!ativo || visivel || !temValor) return <>{children}</>;
  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none select-none blur-sm" inert>
        {children}
      </div>
      <button
        type="button"
        onClick={() => setVisivel(true)}
        className="absolute inset-0 flex items-center justify-center gap-1.5 rounded-ui bg-fundo/40 text-sm font-medium text-primaria"
      >
        <Eye size={16} aria-hidden />
        Mostrar {rotulo.toLowerCase()} (campo sensível)
      </button>
    </div>
  );
}

const ROTULO_CLASSE = 'text-sm font-medium';

function Rotulo({ campo, id }: { campo: CampoFormulario; id?: string }) {
  return (
    <span id={id} className={ROTULO_CLASSE}>
      {campo.alerta && (
        <span className="mr-1 inline-flex align-[-2px] text-primaria">
          <IconeAlerta alerta={campo.alerta} tamanho={15} />
        </span>
      )}
      {campo.rotulo}
    </span>
  );
}

function Ajuda({ texto }: { texto: string | null }) {
  return texto ? <p className="m-0 text-xs text-texto-suave">{texto}</p> : null;
}

/** Um campo do formulário, do jeito do seu tipo. */
export function CampoResposta({
  campo: c,
  valor: v,
  aoMudar,
}: {
  campo: CampoFormulario;
  valor: ValorCampo;
  aoMudar: (v: Partial<ValorCampo>) => void;
}) {
  const idRotulo = useId();
  const ajuda = c.ajuda ?? undefined;
  switch (c.tipo) {
    case 'instrucao':
      return (
        <div className="rounded-ui bg-superficie px-3 py-2.5 text-sm">
          <p className="m-0 font-medium">{c.rotulo}</p>
          {c.ajuda && <p className="m-0 mt-1 text-texto-suave whitespace-pre-wrap">{c.ajuda}</p>}
        </div>
      );
    case 'texto_curto':
      return (
        <CampoTexto
          rotulo={c.rotulo}
          ajuda={ajuda}
          value={v.texto ?? ''}
          onChange={(e) => aoMudar({ texto: e.target.value })}
        />
      );
    case 'data':
      return (
        <CampoTexto
          rotulo={c.rotulo}
          ajuda={ajuda}
          type="date"
          value={v.data ?? ''}
          onChange={(e) => aoMudar({ data: e.target.value || null })}
        />
      );
    case 'numero':
      return (
        <CampoTexto
          rotulo={c.rotulo}
          ajuda={ajuda}
          type="number"
          inputMode="decimal"
          step="any"
          value={v.numero ?? ''}
          onChange={(e) =>
            aoMudar({ numero: e.target.value === '' ? null : Number(e.target.value) })
          }
        />
      );
    case 'sim_nao':
    case 'sim_nao_detalhe':
      return (
        <div className="flex flex-col gap-1.5">
          <Rotulo campo={c} />
          <Ajuda texto={c.ajuda} />
          <Segmentado<SimNao>
            rotulo={c.rotulo}
            valor={v.sim === null ? null : v.sim ? 'sim' : 'nao'}
            aoMudar={(s) => aoMudar({ sim: s === 'sim' })}
            opcoes={[
              { valor: 'sim', rotulo: 'Sim' },
              { valor: 'nao', rotulo: 'Não' },
            ]}
          />
          {c.tipo === 'sim_nao_detalhe' && v.sim === true && (
            <CampoArea
              rotulo={`Detalhe: ${c.rotulo}`}
              value={v.texto ?? ''}
              onChange={(e) => aoMudar({ texto: e.target.value })}
              rows={2}
            />
          )}
          {c.tipo === 'sim_nao' && v.texto && (
            <p className="m-0 text-xs text-texto-suave">Do app antigo: {v.texto}</p>
          )}
        </div>
      );
    case 'escolha_unica': {
      const escolhas = c.opcoes.escolhas ?? [];
      const nome = `escolha-${c.id}`;
      // Uma resposta que não está mais entre as opções continua aparecendo.
      const todas = v.texto && !escolhas.includes(v.texto) ? [...escolhas, v.texto] : escolhas;
      return (
        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
          <legend className={`${ROTULO_CLASSE} mb-1.5 p-0`}>{c.rotulo}</legend>
          <Ajuda texto={c.ajuda} />
          <div className="flex flex-wrap gap-1.5">
            {todas.map((e) => (
              <Opcao
                key={e}
                tipo="radio"
                nome={nome}
                marcada={v.texto === e}
                aoMudar={() => aoMudar({ texto: e })}
              >
                {e}
              </Opcao>
            ))}
            {v.texto && (
              <button
                type="button"
                onClick={() => aoMudar({ texto: null })}
                className="min-h-10 px-2 text-xs text-primaria"
              >
                Limpar
              </button>
            )}
          </div>
        </fieldset>
      );
    }
    case 'multipla_escolha': {
      const escolhas = c.opcoes.escolhas ?? [];
      const marcadas = v.lista ?? [];
      const todas = [...escolhas, ...marcadas.filter((m) => !escolhas.includes(m))];
      return (
        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
          <legend className={`${ROTULO_CLASSE} mb-1.5 p-0`}>{c.rotulo}</legend>
          <Ajuda texto={c.ajuda} />
          <div className="flex flex-wrap gap-1.5">
            {todas.map((e) => (
              <Opcao
                key={e}
                tipo="checkbox"
                marcada={marcadas.includes(e)}
                aoMudar={(sim) =>
                  aoMudar({
                    lista: sim ? [...marcadas, e] : marcadas.filter((m) => m !== e),
                  })
                }
              >
                {e}
              </Opcao>
            ))}
          </div>
        </fieldset>
      );
    }
    case 'escala': {
      const min = c.opcoes.min ?? 0;
      const max = c.opcoes.max ?? 10;
      const passos = Array.from({ length: max - min + 1 }, (_, i) => min + i);
      return (
        <div className="flex flex-col gap-1.5">
          <Rotulo campo={c} id={idRotulo} />
          <Ajuda texto={c.ajuda} />
          <div
            role="radiogroup"
            aria-labelledby={idRotulo}
            className="grid gap-1"
            style={{ gridTemplateColumns: `repeat(${passos.length}, minmax(0, 1fr))` }}
          >
            {passos.map((n) => (
              // biome-ignore lint/a11y/useSemanticElements: botões de rádio estilizados como escala
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={v.numero === n}
                onClick={() => aoMudar({ numero: v.numero === n ? null : n })}
                className={`h-10 rounded-ui border text-sm tabular-nums ${
                  v.numero === n
                    ? 'border-primaria bg-primaria font-semibold text-sobre-primaria'
                    : 'border-borda bg-superficie text-texto'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          {(c.opcoes.rotuloMin || c.opcoes.rotuloMax) && (
            <div className="flex justify-between text-xs text-texto-suave">
              <span>{c.opcoes.rotuloMin}</span>
              <span>{c.opcoes.rotuloMax}</span>
            </div>
          )}
        </div>
      );
    }
    case 'lista_medicamentos':
      return <ListaMedicamentos campo={c} itens={v.medicamentos ?? []} aoMudar={aoMudar} />;
    default:
      return (
        <CampoArea
          rotulo={c.rotulo}
          ajuda={ajuda}
          value={v.texto ?? ''}
          onChange={(e) => aoMudar({ texto: e.target.value })}
          rows={3}
        />
      );
  }
}

function Opcao({
  tipo,
  nome,
  marcada,
  aoMudar,
  children,
}: {
  tipo: 'radio' | 'checkbox';
  nome?: string;
  marcada: boolean;
  aoMudar: (marcada: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label
      className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-ui border px-3 text-sm ${
        marcada ? 'border-primaria bg-info-fundo font-medium' : 'border-borda bg-superficie'
      }`}
    >
      <input
        type={tipo}
        name={nome}
        checked={marcada}
        onChange={(e) => aoMudar(e.target.checked)}
        className="accent-[var(--color-primaria)]"
      />
      {children}
    </label>
  );
}

const MEDICAMENTO_VAZIO: Medicamento = { nome: '', dose: '', horario: '' };

function ListaMedicamentos({
  campo: c,
  itens,
  aoMudar,
}: {
  campo: CampoFormulario;
  itens: Medicamento[];
  aoMudar: (v: Partial<ValorCampo>) => void;
}) {
  const linhas = itens.length > 0 ? itens : [MEDICAMENTO_VAZIO];
  const trocar = (i: number, m: Partial<Medicamento>) =>
    aoMudar({ medicamentos: linhas.map((x, j) => (j === i ? { ...x, ...m } : x)) });
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className={`${ROTULO_CLASSE} mb-1.5 p-0`}>
        {c.alerta && (
          <span className="mr-1 inline-flex align-[-2px] text-primaria">
            <IconeAlerta alerta={c.alerta} tamanho={15} />
          </span>
        )}
        {c.rotulo}
      </legend>
      <Ajuda texto={c.ajuda} />
      {linhas.map((m, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a linha é a posição na lista
        <div key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
          <CampoTexto
            rotulo={`Medicamento ${i + 1}`}
            value={m.nome}
            onChange={(e) => trocar(i, { nome: e.target.value })}
            className="col-span-2 sm:col-span-1"
          />
          <CampoTexto
            rotulo="Dose"
            value={m.dose}
            onChange={(e) => trocar(i, { dose: e.target.value })}
          />
          <CampoTexto
            rotulo="Horário"
            value={m.horario}
            onChange={(e) => trocar(i, { horario: e.target.value })}
          />
          <button
            type="button"
            aria-label={`Tirar medicamento ${i + 1}`}
            onClick={() => aoMudar({ medicamentos: linhas.filter((_, j) => j !== i) })}
            className={`${estiloBotao({ variante: 'fantasma', icone: true })} mt-6`}
          >
            <Trash2 size={16} aria-hidden />
          </button>
        </div>
      ))}
      <Botao
        type="button"
        variante="secundaria"
        className="w-fit"
        onClick={() => aoMudar({ medicamentos: [...linhas, MEDICAMENTO_VAZIO] })}
      >
        <Plus size={16} aria-hidden /> Outro medicamento
      </Botao>
    </fieldset>
  );
}
