// Assistente de documentos da Resolução CFP nº 06/2019 (grupo C, 06/11/2026). Abre da aba
// Documentos da ficha: a psicóloga escolhe o tipo (declaração, atestado, relatório, relatório
// multiprofissional, laudo, parecer) e preenche a estrutura obrigatória dele, seção por seção. A IA
// do aparelho pode rascunhar cada seção a partir da ficha e das evoluções, mas o texto só entra se
// ela aceitar. Antes de gerar, as checagens (documentos/cfp.ts) apontam o que falta ou o que a
// Resolução não permite. O PDF sai com "página X de Y" e espaço de rubrica, e fica no registro.
import { hojeLocal, idade } from '@psixia/core';
import { Botao, CampoEscolha, CampoTexto, Info } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  Check,
  CircleAlert,
  FileText,
  ListChecks,
  Plus,
  Sparkles,
  TriangleAlert,
  Wand2,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useFicha } from '../app/ficha';
import { pedirIAComInstrucao, textoDosRegistros, useSituacaoIA } from '../app/ia';
import { useRascunho } from '../app/rascunho';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import {
  type Aviso,
  type ContextoIA,
  conferir,
  type DefSecao,
  ESPECIES,
  type EspecieCfp,
  ehEspecieCfp,
  emTextoCorrido,
  entradaIA,
  instrucaoIA,
  podeEmitir,
  type RascunhoCfp,
  rascunhoVazio,
  secoesDe,
  TIPOS_SOLICITANTE,
  textoDeclaracao,
} from '../documentos/cfp';
import { emitirCfp, entregar, FaltaProfissional } from '../documentos/emitir';
import { ComoAssinar } from './AssinaturaGovBr';
import { AvisoRascunho, CabecalhoInterno, Carregando, NaoEncontrado } from './comum';
import { SemIA } from './IA';

export function TelaDocumentoCfp({ id, especie }: { id: string; especie: string }) {
  const { ficha } = useFicha(id);
  if (ficha === undefined) return <Carregando />;
  if (ficha === null) return <NaoEncontrado />;
  if (!ehEspecieCfp(especie)) return <NaoEncontrado />;
  return <Assistente ficha={ficha} especie={especie} />;
}

const voltarFicha = (id: string) => ({
  to: '/pacientes/$id' as const,
  params: { id },
  search: { secao: 'documentos' },
});

type Resultado =
  | { gerando: true }
  | { numero: string; arquivo: File }
  | { erro: string; semProfissional: boolean };

function contextoDaFicha(ficha: FichaPaciente): ContextoIA {
  const datas = ficha.sessoes
    .map((s) => s.data)
    .filter((d): d is string => d !== null)
    .sort();
  return {
    atendido: ficha.nome,
    idade:
      ficha.nascimento && ficha.nascimento_confirmado ? idade(ficha.nascimento, hojeLocal()) : null,
    profissao: ficha.profissao,
    escolaridade: ficha.escolaridade,
    planoTerapeutico: ficha.planoTerapeutico,
    registros: textoDosRegistros(ficha.sessoes, 20),
    quantasSessoes: ficha.sessoes.length,
    primeira: datas[0] ?? null,
    ultima: datas.at(-1) ?? null,
  };
}

function Assistente({ ficha, especie }: { ficha: FichaPaciente; especie: EspecieCfp }) {
  const def = ESPECIES[especie];
  const [r, setR] = useState<RascunhoCfp>(() => {
    const vazio = rascunhoVazio(especie, ficha.nome);
    if (especie !== 'declaracao') return vazio;
    return { ...vazio, secoes: { acompanhamento: textoDeclaracao(ficha.sessoes, null) } };
  });
  const rascunho = useRascunho(`documento-cfp:${ficha.id}:${especie}`, r, setR);
  const [cidade, setCidade] = useState<string | null>(null);
  const [mostrarConferencia, setMostrarConferencia] = useState(false);
  const [resultado, setResultado] = useState<Resultado>();

  useEffect(() => {
    pedir('obterProfissional', {}).then((p) =>
      setCidade(p?.cidade ? `${p.cidade}${p.uf ? `/${p.uf}` : ''}` : null),
    );
  }, []);

  const secoes = secoesDe(especie, r.autores);
  const avisos = conferir(r);
  const pode = podeEmitir(avisos);
  const mudar = <K extends keyof RascunhoCfp>(k: K, v: RascunhoCfp[K]) =>
    setR((atual) => ({ ...atual, [k]: v }));
  const mudarSecao = (secao: string, texto: string) =>
    setR((atual) => ({ ...atual, secoes: { ...atual.secoes, [secao]: texto } }));
  // Os avisos só aparecem no lugar depois de "Conferir" (antes disso, tudo vazio seria um mar de erros).
  const avisosDe = (onde: string) =>
    mostrarConferencia ? avisos.filter((a) => a.onde === onde) : [];
  const erroDe = (onde: string) => avisosDe(onde).find((a) => a.nivel === 'erro')?.texto;

  async function gerar() {
    setMostrarConferencia(true);
    if (!pode) return;
    setResultado({ gerando: true });
    try {
      const feito = await emitirCfp(r, ficha);
      await rascunho.salvo(r);
      setResultado(feito);
    } catch (e) {
      setResultado({ erro: (e as Error).message, semProfissional: e instanceof FaltaProfissional });
    }
  }

  const contexto = contextoDaFicha(ficha);
  const gerando = resultado !== undefined && 'gerando' in resultado;

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: ficha.nome, link: voltarFicha(ficha.id) }}
        titulo={def.nome}
        subtitulo={`Resolução CFP nº 06/2019, ${def.artigo}`}
        info={
          <>
            {def.sobre} Preencha cada parte da estrutura que a Resolução pede. O PDF sai com as
            folhas numeradas ("página X de Y") e o espaço da rubrica, e fica registrado na aba
            Documentos do paciente.
          </>
        }
      />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-4">
        <AvisoRascunho rascunho={rascunho} />

        <Cartao titulo={def.numerado ? '1. Identificação' : 'Identificação'}>
          <CampoTexto
            rotulo="Nome de quem foi atendido"
            ajuda="Nome completo ou nome social."
            value={r.atendido}
            onChange={(e) => mudar('atendido', e.target.value)}
            erro={erroDe('atendido')}
          />
          {especie === 'atestado' && (
            <CampoTexto
              rotulo="Dados sociodemográficos (se precisar)"
              ajuda="Só quando forem necessários para a finalidade. Ex.: idade, escolaridade."
              value={r.sociodemografico}
              onChange={(e) => mudar('sociodemografico', e.target.value)}
            />
          )}
          {def.solicitante && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <CampoTexto
                rotulo="Quem pediu o documento"
                ajuda="O solicitante: a pessoa, a empresa, a escola, o juízo…"
                value={r.solicitante}
                onChange={(e) => mudar('solicitante', e.target.value)}
                erro={erroDe('solicitante')}
              />
              <CampoEscolha
                rotulo="Tipo de solicitante"
                value={r.tipoSolicitante}
                onChange={(e) => mudar('tipoSolicitante', e.target.value)}
                opcoes={TIPOS_SOLICITANTE.map((t) => ({ valor: t, rotulo: t }))}
              />
            </div>
          )}
          <CampoTexto
            rotulo="Finalidade"
            ajuda="Para que serve o documento. Ex.: justificar faltas no trabalho, apresentar à escola."
            value={r.finalidade}
            onChange={(e) => mudar('finalidade', e.target.value)}
            erro={erroDe('finalidade')}
          />
          <CampoTexto
            rotulo="Destinatário (se não for o solicitante)"
            ajuda="Fica só no registro do documento, para você saber para quem foi."
            value={r.destinatario}
            onChange={(e) => mudar('destinatario', e.target.value)}
          />
          {def.qualificacao && (
            <CampoTexto
              rotulo="Sua qualificação na área"
              ajuda="O parecer pede a qualificação que mostra sua competência no assunto (art. 14, § 2º). Ex.: especialista em Psicologia Jurídica."
              value={r.qualificacao}
              onChange={(e) => mudar('qualificacao', e.target.value)}
              erro={erroDe('qualificacao')}
            />
          )}
          {def.multiprofissional && (
            <Autores
              autores={r.autores}
              aoMudar={(a) => mudar('autores', a)}
              erro={erroDe('autores')}
            />
          )}
        </Cartao>

        {secoes.map((s, i) => (
          <Secao
            key={s.id}
            numero={def.numerado ? i + 2 : null}
            secao={s}
            texto={r.secoes[s.id] ?? ''}
            aoMudar={(t) => mudarSecao(s.id, t)}
            avisos={avisosDe(s.id)}
            extra={
              <>
                {especie === 'declaracao' && (
                  <Botao
                    type="button"
                    onClick={() => mudarSecao(s.id, textoDeclaracao(ficha.sessoes, cidade))}
                  >
                    <Wand2 size={16} aria-hidden />
                    Preencher com as sessões
                  </Botao>
                )}
                {def.corrido && /\n/.test((r.secoes[s.id] ?? '').trim()) && (
                  <Botao
                    type="button"
                    onClick={() => mudarSecao(s.id, emTextoCorrido(r.secoes[s.id] ?? ''))}
                  >
                    Juntar em texto corrido
                  </Botao>
                )}
              </>
            }
            ia={
              instrucaoIA(especie, s) ? (
                <IASecao
                  instrucao={instrucaoIA(especie, s) as string}
                  entrada={() => entradaIA(r, s, contexto)}
                  texto={r.secoes[s.id] ?? ''}
                  aoUsar={(t) => mudarSecao(s.id, t)}
                  semRegistros={!contexto.registros.trim()}
                />
              ) : null
            }
          />
        ))}

        <Cartao titulo="Fechamento">
          <CampoTexto
            rotulo="Prazo de validade"
            ajuda="Vai no último parágrafo (art. 17). Use o prazo da norma do assunto, se houver; senão, o que você definir. Ex.: 30 dias, 6 meses."
            value={r.validade}
            onChange={(e) => mudar('validade', e.target.value)}
            erro={erroDe('validade')}
            className="sm:max-w-xs"
          />
          <label className="flex min-h-10 items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={r.nota}
              onChange={(e) => mudar('nota', e.target.checked)}
            />
            <span>
              Incluir a observação de sigilo e uso
              <span className="block text-xs text-texto-suave">{def.nota}</span>
            </span>
          </label>
          <p className="m-0 text-xs text-texto-suave">
            Depois vêm o local e a data, seu nome, o CRP e a assinatura
            {r.autores.length ? ', com os outros profissionais' : ''}.
          </p>
        </Cartao>

        <section
          aria-label="Conferência"
          className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
        >
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold">
            <ListChecks size={18} aria-hidden className="text-primaria" />
            Conferência
            <Info rotulo="Sobre a conferência">
              O Psixia confere os campos obrigatórios e algumas regras da Resolução CFP 06/2019. Não
              substitui a sua revisão: a responsabilidade técnica pelo documento é sua.
            </Info>
          </h2>
          {mostrarConferencia ? <ListaAvisos avisos={avisos} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Botao variante="primaria" onClick={() => void gerar()} disabled={gerando}>
              <FileText size={16} aria-hidden />
              {gerando ? 'Gerando…' : 'Conferir e gerar o PDF'}
            </Botao>
            <Link {...voltarFicha(ficha.id)} className="text-sm text-primaria">
              Voltar aos documentos
            </Link>
          </div>
          <Resultado resultado={resultado} devolutiva={def.devolutiva} />
        </section>
      </div>
    </>
  );
}

function Cartao({
  titulo,
  info,
  children,
}: {
  titulo: string;
  info?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className="flex flex-col gap-4 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <h2 className="m-0 flex items-center gap-1.5 text-base font-semibold">
        {titulo}
        {info && <Info rotulo={`Sobre: ${titulo}`}>{info}</Info>}
      </h2>
      {children}
    </section>
  );
}

function Secao({
  numero,
  secao,
  texto,
  aoMudar,
  avisos,
  extra,
  ia,
}: {
  numero: number | null;
  secao: DefSecao;
  texto: string;
  aoMudar: (t: string) => void;
  avisos: Aviso[];
  extra: ReactNode;
  ia: ReactNode;
}) {
  const titulo = numero ? `${numero}. ${secao.titulo}` : secao.titulo;
  const erro = avisos.some((a) => a.nivel === 'erro');
  return (
    <Cartao titulo={titulo} info={secao.ajuda}>
      <textarea
        aria-label={secao.titulo}
        value={texto}
        onChange={(e) => aoMudar(e.target.value)}
        rows={secao.id === 'referencias' ? 4 : 7}
        aria-invalid={erro || undefined}
        className={`rounded-ui border bg-superficie px-3 py-2.5 text-[15px] leading-relaxed text-texto outline-none focus:border-primaria ${erro ? 'border-perigo' : 'border-transparent'}`}
      />
      {avisos.length > 0 && <ListaAvisos avisos={avisos} />}
      <div className="flex flex-wrap gap-2 empty:hidden">{extra}</div>
      {ia}
    </Cartao>
  );
}

function ListaAvisos({ avisos }: { avisos: readonly Aviso[] }) {
  if (avisos.length === 0)
    return (
      <p className="m-0 flex items-center gap-2 text-sm text-sucesso" role="status">
        <Check size={16} aria-hidden />
        Tudo certo com a estrutura. Revise o texto antes de assinar.
      </p>
    );
  return (
    <ul aria-label="Avisos" className="m-0 flex list-none flex-col gap-1.5 p-0">
      {avisos.map((a) => (
        <li
          key={`${a.onde}-${a.texto}`}
          className={`flex items-start gap-2 text-sm ${a.nivel === 'erro' ? 'text-perigo' : 'text-aviso'}`}
        >
          {a.nivel === 'erro' ? (
            <CircleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />
          ) : (
            <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />
          )}
          <span>
            <span className="sr-only">{a.nivel === 'erro' ? 'Falta: ' : 'Atenção: '}</span>
            {a.texto}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Autores({
  autores,
  aoMudar,
  erro,
}: {
  autores: RascunhoCfp['autores'];
  aoMudar: (a: RascunhoCfp['autores']) => void;
  erro: string | undefined;
}) {
  const mudar = (i: number, campo: 'nome' | 'categoria' | 'registro', v: string) =>
    aoMudar(autores.map((a, j) => (j === i ? { ...a, [campo]: v } : a)));
  return (
    <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
      <legend className="mb-2 flex items-center gap-1.5 p-0 text-sm font-medium">
        Outros profissionais que assinam
        <Info rotulo="Sobre os outros profissionais">
          O relatório multiprofissional leva o nome, a categoria e o registro de todos os autores
          (art. 12). Cada um faz a própria análise, que aparece numa seção com o nome dele.
        </Info>
      </legend>
      {autores.map((a, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: a lista só muda pelos botões daqui
          key={i}
          className="grid grid-cols-1 gap-2 rounded-xl border border-borda p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
        >
          <CampoTexto
            rotulo={`Nome do profissional ${i + 1}`}
            value={a.nome}
            onChange={(e) => mudar(i, 'nome', e.target.value)}
          />
          <CampoTexto
            rotulo="Categoria"
            placeholder="Ex.: Psiquiatra"
            value={a.categoria}
            onChange={(e) => mudar(i, 'categoria', e.target.value)}
          />
          <CampoTexto
            rotulo="Registro"
            placeholder="Ex.: CRM 000000"
            value={a.registro}
            onChange={(e) => mudar(i, 'registro', e.target.value)}
          />
          <Botao
            type="button"
            variante="fantasma"
            aria-label={`Tirar o profissional ${i + 1}`}
            onClick={() => aoMudar(autores.filter((_, j) => j !== i))}
          >
            <X size={16} aria-hidden />
          </Botao>
        </div>
      ))}
      {erro && <p className="m-0 text-xs text-perigo">{erro}</p>}
      <Botao
        type="button"
        className="w-fit"
        onClick={() => aoMudar([...autores, { nome: '', categoria: '', registro: '' }])}
      >
        <Plus size={16} aria-hidden />
        Outro profissional
      </Botao>
    </fieldset>
  );
}

type EstadoIA =
  | { tipo: 'parado' }
  | { tipo: 'pensando'; baixado: number | null }
  | { tipo: 'pronto'; texto: string }
  | { tipo: 'erro'; texto: string };

/** A IA do aparelho rascunha a seção; o texto só entra se a psicóloga aceitar. */
function IASecao({
  instrucao,
  entrada,
  texto,
  aoUsar,
  semRegistros,
}: {
  instrucao: string;
  entrada: () => string;
  texto: string;
  aoUsar: (t: string) => void;
  semRegistros: boolean;
}) {
  const [situacao, setSituacao] = useSituacaoIA();
  const [estado, setEstado] = useState<EstadoIA>({ tipo: 'parado' });
  const [antes, setAntes] = useState<string>();
  if (situacao === undefined) return null;
  if (situacao === 'indisponivel') return <SemIA />;

  async function rascunhar() {
    setEstado({ tipo: 'pensando', baixado: situacao === 'pronta' ? null : 0 });
    try {
      const t = await pedirIAComInstrucao(instrucao, entrada(), (f) =>
        setEstado({ tipo: 'pensando', baixado: f }),
      );
      setSituacao('pronta');
      setEstado(
        t ? { tipo: 'pronto', texto: t } : { tipo: 'erro', texto: 'A IA não devolveu nada.' },
      );
    } catch (e) {
      setEstado({ tipo: 'erro', texto: `A IA não conseguiu: ${(e as Error).message}` });
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Botao type="button" disabled={estado.tipo === 'pensando'} onClick={() => void rascunhar()}>
          <Sparkles size={16} aria-hidden />
          Rascunhar com a IA
        </Botao>
        <Info rotulo="Sobre o rascunho da IA">
          A IA do navegador lê a ficha, as evoluções das sessões e o que você já escreveu, e propõe
          um texto para esta parte. Tudo fica no aparelho. Ela pode errar: o texto só entra se você
          aceitar, e você revisa tudo antes de assinar.
          {semRegistros ? ' Este paciente ainda não tem evoluções registradas.' : ''}
        </Info>
        {antes !== undefined && (
          <Botao
            type="button"
            variante="fantasma"
            onClick={() => {
              aoUsar(antes);
              setAntes(undefined);
            }}
          >
            Desfazer
          </Botao>
        )}
      </div>
      {estado.tipo === 'pensando' && (
        <p className="m-0 flex items-center gap-2 text-xs text-texto-suave" role="status">
          <Sparkles size={14} aria-hidden className="animate-pulse text-primaria" />
          {estado.baixado !== null && estado.baixado < 1
            ? `Baixando a IA do navegador (${Math.round(estado.baixado * 100)}%). Só na primeira vez.`
            : 'Rascunhando…'}
        </p>
      )}
      {estado.tipo === 'erro' && (
        <p className="m-0 text-xs text-perigo" role="alert">
          {estado.texto}
        </p>
      )}
      {estado.tipo === 'pronto' && (
        <section
          aria-label="Sugestão da IA"
          className="flex flex-col gap-2 rounded-2xl border border-primaria/30 bg-info-fundo p-3"
        >
          <h3 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-primaria">
            <Sparkles size={14} aria-hidden />
            Sugestão da IA: revise antes de usar
          </h3>
          <p className="m-0 text-sm leading-relaxed whitespace-pre-wrap">{estado.texto}</p>
          <div className="flex flex-wrap gap-2">
            <Botao
              type="button"
              variante="primaria"
              onClick={() => {
                setAntes(texto);
                aoUsar(estado.texto);
                setEstado({ tipo: 'parado' });
              }}
            >
              <Check size={16} aria-hidden />
              Usar este texto
            </Botao>
            <Botao type="button" variante="fantasma" onClick={() => setEstado({ tipo: 'parado' })}>
              <X size={16} aria-hidden />
              Descartar
            </Botao>
          </div>
        </section>
      )}
    </div>
  );
}

function Resultado({
  resultado,
  devolutiva,
}: {
  resultado: Resultado | undefined;
  devolutiva: boolean;
}) {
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
    <div className="flex flex-col gap-2" role="status">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">Documento nº {resultado.numero} pronto e registrado.</span>
        <Botao variante="primaria" onClick={() => void entregar(resultado.arquivo)}>
          Abrir o PDF
        </Botao>
        <ComoAssinar arquivo={resultado.arquivo} />
      </div>
      <p className="m-0 text-xs text-texto-suave">
        Na aba Documentos do paciente você registra a entrega
        {devolutiva ? ' e a entrevista devolutiva, que é obrigatória para este documento' : ''}, e
        anexa o PDF assinado.
      </p>
    </div>
  );
}
