// Pacientes › Supervisão (06/11): o lado clínico da supervisão. (1) Pacote para supervisão: escolher
// o paciente e as sessões, pseudonimizar (regras fixas e, havendo, a IA do aparelho apontando nomes
// e lugares), revisar lado a lado e exportar em PDF ou em arquivo cifrado com senha. (2) Abrir um
// pacote recebido. (3) Registro simples das horas de supervisão recebida. O custo da supervisão
// (financeiro) não fica aqui.
import { dataBr, hojeLocal } from '@psixia/core';
import { fraquezaDaSenha, SENHA_MINIMA } from '@psixia/crypto/regras';
import { Botao, CampoArea, CampoEscolha, CampoTexto, Etiqueta, Info, Segmentado } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { FileDown, FileLock2, FolderOpen, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { carregarModulo } from '../app/carregarModulo';
import {
  aplicarTrocas,
  INSTRUCAO_PSEUDONIMIZAR,
  juntarTrocas,
  lerListaIA,
  rotuloRelativo,
  type TipoTroca,
  type Troca,
  trocasAutomaticas,
} from '../app/pseudonimizar';
import { useSessao } from '../app/sessao';
import type { PacoteSupervisao } from '../app/supervisao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { HoraSupervisao } from '../banco/clinico';
import type { FichaPaciente } from '../banco/pacientes';
import { entregar, FaltaProfissional, pdfSupervisao } from '../documentos/emitir';
import { CabecalhoInterno, CorpoTela } from './comum';
import { AndamentoLivre, SEM_IA, useIALivre } from './IA';

type Aba = 'pacote' | 'abrir' | 'horas';

export function TelaSupervisao({ paciente }: { paciente?: string | undefined }) {
  const [aba, setAba] = useState<Aba>('pacote');
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Pacientes', link: { to: '/pacientes' } }}
        titulo="Supervisão"
        info="Montar o material de um caso para levar à supervisão, sem dados que identifiquem a pessoa, abrir um pacote recebido e anotar as horas de supervisão. Tudo fica no aparelho até você exportar."
      >
        <Segmentado<Aba>
          rotulo="Parte da supervisão"
          valor={aba}
          aoMudar={setAba}
          opcoes={[
            { valor: 'pacote', rotulo: 'Pacote' },
            { valor: 'abrir', rotulo: 'Abrir pacote' },
            { valor: 'horas', rotulo: 'Horas' },
          ]}
        />
      </CabecalhoInterno>
      <CorpoTela>
        {aba === 'pacote' && <MontarPacote inicial={paciente} />}
        {aba === 'abrir' && <AbrirPacote />}
        {aba === 'horas' && <HorasSupervisao />}
      </CorpoTela>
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
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5"
    >
      <h2 className="m-0 flex items-center gap-1.5 text-base font-bold">
        {titulo}
        {info && <Info rotulo={`Sobre: ${titulo}`}>{info}</Info>}
      </h2>
      {children}
    </section>
  );
}

// ─── Pacote ──────────────────────────────────────────────────────────────────────────────────

type Revisao = {
  trocas: Troca[];
  /** Texto final de cada sessão (e do contexto, no índice -1), quando a psicóloga editou à mão. */
  editados: Record<number, string>;
};

const NOME_TIPO: Record<TipoTroca, string> = {
  paciente: 'Paciente',
  pessoa: 'Pessoa',
  lugar: 'Lugar',
  data: 'Data',
  documento: 'Documento',
  contato: 'Contato',
};

function MontarPacote({ inicial }: { inicial?: string | undefined }) {
  const { pacientes } = useSessao();
  const opcoes = useMemo(
    () =>
      [...pacientes]
        .filter((p) => p.sessoes.length > 0)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
        .map((p) => ({ valor: p.id, rotulo: p.nome })),
    [pacientes],
  );
  const [pacienteId, setPacienteId] = useState(inicial ?? '');
  const [ficha, setFicha] = useState<FichaPaciente | null>();
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [contexto, setContexto] = useState('');
  const [revisao, setRevisao] = useState<Revisao>();
  const ia = useIALivre();

  useEffect(() => {
    setRevisao(undefined);
    if (!pacienteId) {
      setFicha(null);
      return;
    }
    let vivo = true;
    pedir('obterPaciente', { id: pacienteId }).then((f) => {
      if (!vivo) return;
      setFicha(f);
      // As três últimas sessões com registro já vêm marcadas.
      setMarcadas(
        new Set(
          (f?.sessoes ?? [])
            .filter((s) => s.evolucao?.trim())
            .slice(0, 3)
            .map((s) => s.id),
        ),
      );
    });
    return () => {
      vivo = false;
    };
  }, [pacienteId]);

  const comRegistro = ficha?.sessoes.filter((s) => s.evolucao?.trim()) ?? [];
  // Da mais antiga para a mais recente, como se lê um caso.
  const escolhidas = [...comRegistro].reverse().filter((s) => marcadas.has(s.id));
  const originais = escolhidas.map((s) => s.evolucao?.trim() ?? '');

  async function pseudonimizar() {
    if (!ficha) return;
    const tudo = [contexto, ...originais].join('\n\n');
    const auto = trocasAutomaticas(tudo, {
      paciente: ficha.nome,
      pessoas: [ficha.contato_nome],
      lugares: [ficha.naturalidade],
    });
    let daIA: Omit<Troca, 'marcador'>[] = [];
    if (ia.situacao !== 'indisponivel') {
      const r = await ia.rodar(
        INSTRUCAO_PSEUDONIMIZAR,
        tudo,
        'Procurando nomes, lugares e datas nos registros…',
      );
      if (r) daIA = lerListaIA(r, tudo);
    }
    setRevisao({ trocas: juntarTrocas(auto, daIA), editados: {} });
  }

  return (
    <>
      <Cartao
        titulo="Pacote para supervisão"
        info="Os registros escolhidos saem sem nome, lugares, datas exatas, CPF e contatos: tudo vira marcador ([PACIENTE], [PESSOA 1], [DATA]…). Você confere lado a lado antes de exportar."
      >
        <CampoEscolha
          rotulo="Paciente"
          value={pacienteId}
          onChange={(e) => setPacienteId(e.target.value)}
          opcoes={[{ valor: '', rotulo: 'Escolha o paciente' }, ...opcoes]}
        />
        {ficha && comRegistro.length === 0 && (
          <p className="m-0 text-sm text-texto-suave">
            Este paciente ainda não tem sessões com registro escrito.
          </p>
        )}
        {ficha && comRegistro.length > 0 && (
          <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
            <legend className="mb-1 text-sm font-medium">
              Sessões ({marcadas.size} escolhidas)
            </legend>
            <ul className="m-0 flex max-h-64 list-none flex-col gap-1 overflow-y-auto p-0">
              {comRegistro.map((s) => (
                <li key={s.id}>
                  <label className="flex items-start gap-2 rounded-ui px-1 py-1 text-sm hover:bg-superficie">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={marcadas.has(s.id)}
                      onChange={(e) => {
                        const n = new Set(marcadas);
                        if (e.target.checked) n.add(s.id);
                        else n.delete(s.id);
                        setMarcadas(n);
                        setRevisao(undefined);
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold tabular-nums">
                        {s.data ? dataBr(s.data) : 'Sem data'}
                      </span>{' '}
                      <span className="line-clamp-1 text-texto-suave">{s.evolucao?.trim()}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        {ficha && comRegistro.length > 0 && (
          <CampoArea
            rotulo="O que levar para a supervisão"
            ajuda="Opcional: contexto do caso e suas dúvidas. Também passa pela troca de nomes."
            rows={3}
            value={contexto}
            onChange={(e) => {
              setContexto(e.target.value);
              setRevisao(undefined);
            }}
          />
        )}
        {ficha && marcadas.size > 0 && !revisao && (
          <div className="flex flex-wrap items-center gap-2">
            <Botao
              variante="primaria"
              disabled={!!ia.pensando}
              onClick={() => void pseudonimizar()}
            >
              <Sparkles size={16} aria-hidden />
              Tirar os dados que identificam
            </Botao>
            {ia.situacao === 'indisponivel' && (
              <span className="flex items-center gap-1.5 text-xs text-texto-suave">
                Sem IA: só as regras fixas (nome, datas, CPF, contatos). Confira e acrescente o
                resto.
                <Info rotulo="Por que não há IA">{SEM_IA}</Info>
              </span>
            )}
          </div>
        )}
        <AndamentoLivre pensando={ia.pensando} />
        {ia.erro && (
          <p className="m-0 text-xs text-perigo" role="alert">
            {ia.erro} As regras fixas foram aplicadas; confira com atenção.
          </p>
        )}
      </Cartao>
      {ficha && revisao && (
        <Revisar
          ficha={ficha}
          datas={escolhidas.map((s) => s.data)}
          originais={originais}
          contexto={contexto}
          revisao={revisao}
          setRevisao={setRevisao}
        />
      )}
    </>
  );
}

function Revisar({
  ficha,
  datas,
  originais,
  contexto,
  revisao,
  setRevisao,
}: {
  ficha: FichaPaciente;
  datas: (string | null)[];
  originais: string[];
  contexto: string;
  revisao: Revisao;
  setRevisao: (r: Revisao) => void;
}) {
  const [novo, setNovo] = useState('');
  const [tipoNovo, setTipoNovo] = useState<TipoTroca>('pessoa');
  const [conferi, setConferi] = useState(false);
  const final = (i: number, original: string) =>
    revisao.editados[i] ?? aplicarTrocas(original, revisao.trocas);
  const textos = originais.map((o, i) => final(i, o));
  const contextoFinal = final(-1, contexto);
  // O nome do paciente (ou parte dele) que ainda aparece depois da troca.
  const sobras = [ficha.nome, ...ficha.nome.split(/\s+/)]
    .filter((p) => p.length > 2)
    .filter((p) =>
      [contextoFinal, ...textos].some((t) =>
        new RegExp(
          `(?<![\\p{L}])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`,
          'iu',
        ).test(t),
      ),
    );
  const pacote: PacoteSupervisao = {
    titulo: 'Material para supervisão',
    paciente: '[PACIENTE]',
    contexto: contextoFinal,
    sessoes: textos.map((texto, i) => ({ rotulo: rotuloRelativo(datas, i), texto })),
    montadoEm: hojeLocal(),
  };

  function tirar(t: Troca) {
    setRevisao({
      ...revisao,
      trocas: juntarTrocas(revisao.trocas.filter((x) => x !== t)),
    });
  }
  function acrescentar() {
    if (!novo.trim()) return;
    setRevisao({
      ...revisao,
      trocas: juntarTrocas(revisao.trocas, [{ original: novo.trim(), tipo: tipoNovo }]),
    });
    setNovo('');
  }

  return (
    <>
      <Cartao
        titulo="Trocas"
        info="Cada item da esquerda vira o marcador da direita em todos os textos. Tire o que não precisa trocar e acrescente o que faltou (um apelido, uma escola, uma empresa)."
      >
        <ul aria-label="Trocas feitas" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {revisao.trocas.map((t) => (
            <li
              key={`${t.tipo}:${t.original}`}
              className="flex max-w-full items-center gap-1 rounded-full bg-superficie py-0.5 pr-1 pl-2.5 text-xs"
            >
              <span className="min-w-0 truncate">
                {t.original} → <strong>{t.marcador}</strong>
              </span>
              <button
                type="button"
                aria-label={`Não trocar ${t.original}`}
                onClick={() => tirar(t)}
                className="flex size-5 shrink-0 items-center justify-center rounded-full text-texto-suave hover:bg-borda"
              >
                <X size={12} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
          <CampoTexto
            rotulo="Trocar também"
            placeholder="Ex.: um apelido ou o nome da escola"
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                acrescentar();
              }
            }}
          />
          <CampoEscolha
            rotulo="Tipo"
            value={tipoNovo}
            onChange={(e) => setTipoNovo(e.target.value as TipoTroca)}
            opcoes={(['pessoa', 'lugar', 'data', 'documento', 'contato'] as const).map((t) => ({
              valor: t,
              rotulo: NOME_TIPO[t],
            }))}
          />
          <Botao onClick={acrescentar} disabled={!novo.trim()}>
            <Plus size={16} aria-hidden />
            Acrescentar
          </Botao>
        </div>
      </Cartao>
      <Cartao
        titulo="Revisão lado a lado"
        info="À esquerda o registro como está no prontuário; à direita o que vai para a supervisão. Dá para corrigir o texto da direita à mão."
      >
        {sobras.length > 0 && (
          <p role="alert" className="m-0 rounded-ui bg-perigo-fundo px-3 py-2 text-sm text-perigo">
            Ainda aparece no texto: {sobras.join(', ')}. Acrescente nas trocas ou corrija à mão.
          </p>
        )}
        {[
          ...(contexto.trim()
            ? [{ i: -1, rotulo: 'O que levar para a supervisão', original: contexto }]
            : []),
          ...originais.map((o, i) => ({ i, rotulo: rotuloRelativo(datas, i), original: o })),
        ].map(({ i, rotulo, original }) => (
          <div key={i} className="flex flex-col gap-1.5">
            <h3 className="m-0 text-sm font-semibold">{rotulo}</h3>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-xs text-texto-suave">Original (fica no aparelho)</span>
                <p className="m-0 rounded-ui bg-superficie px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap">
                  {original}
                </p>
              </div>
              <CampoArea
                rotulo={`Para a supervisão: ${rotulo}`}
                rows={Math.min(12, Math.max(4, Math.ceil(original.length / 60)))}
                value={final(i, original)}
                onChange={(e) =>
                  setRevisao({ ...revisao, editados: { ...revisao.editados, [i]: e.target.value } })
                }
              />
            </div>
          </div>
        ))}
      </Cartao>
      <Exportar
        pacote={pacote}
        conferi={conferi}
        setConferi={setConferi}
        bloqueado={sobras.length > 0}
      />
    </>
  );
}

function Exportar({
  pacote,
  conferi,
  setConferi,
  bloqueado,
}: {
  pacote: PacoteSupervisao;
  conferi: boolean;
  setConferi: (v: boolean) => void;
  bloqueado: boolean;
}) {
  const [senha, setSenha] = useState('');
  const [repetir, setRepetir] = useState('');
  const [ocupado, setOcupado] = useState<'pdf' | 'cifrado'>();
  const [erro, setErro] = useState<{ texto: string; semProfissional?: boolean }>();
  const [pronto, setPronto] = useState<File>();
  const fraqueza = senha ? fraquezaDaSenha(senha) : null;
  const pode = conferi && !bloqueado && !ocupado;

  async function pdf() {
    setErro(undefined);
    setOcupado('pdf');
    try {
      const f = await pdfSupervisao(pacote);
      setPronto(f);
      await entregar(f);
    } catch (e) {
      setErro({ texto: (e as Error).message, semProfissional: e instanceof FaltaProfissional });
    } finally {
      setOcupado(undefined);
    }
  }
  async function cifrado() {
    setErro(undefined);
    if (fraqueza) return setErro({ texto: fraqueza });
    if (senha !== repetir) return setErro({ texto: 'As duas senhas não são iguais.' });
    setOcupado('cifrado');
    try {
      const { cifrarPacote, EXTENSAO_PACOTE } = await carregarModulo(
        () => import('../app/supervisao'),
      );
      const bytes = await cifrarPacote(pacote, senha);
      const f = new File([bytes as BlobPart], `Supervisao ${pacote.montadoEm}${EXTENSAO_PACOTE}`, {
        type: 'application/octet-stream',
      });
      setPronto(f);
      await entregar(f);
    } catch (e) {
      setErro({ texto: (e as Error).message });
    } finally {
      setOcupado(undefined);
    }
  }

  return (
    <Cartao
      titulo="Exportar"
      info="PDF: para ler ou imprimir. Arquivo cifrado: só abre com a senha, no Psixia (Supervisão › Abrir pacote). Mande a senha por outro caminho, nunca junto do arquivo."
    >
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={conferi}
          onChange={(e) => setConferi(e.target.checked)}
        />
        Conferi o texto da direita: não há nada que identifique a pessoa.
      </label>
      <div className="flex flex-wrap gap-2">
        <Botao disabled={!pode} onClick={() => void pdf()}>
          <FileDown size={16} aria-hidden />
          {ocupado === 'pdf' ? 'Gerando o PDF…' : 'Baixar PDF'}
        </Botao>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CampoTexto
          rotulo="Senha do arquivo"
          type="password"
          autoComplete="new-password"
          value={senha}
          erro={fraqueza ?? undefined}
          ajuda={`Pelo menos ${SENHA_MINIMA} caracteres. Uma frase curta é melhor que uma palavra.`}
          onChange={(e) => setSenha(e.target.value)}
        />
        <CampoTexto
          rotulo="Repita a senha"
          type="password"
          autoComplete="new-password"
          value={repetir}
          onChange={(e) => setRepetir(e.target.value)}
        />
      </div>
      <Botao
        variante="primaria"
        className="w-fit"
        disabled={!pode || !senha || !repetir}
        onClick={() => void cifrado()}
      >
        <FileLock2 size={16} aria-hidden />
        {ocupado === 'cifrado' ? 'Cifrando…' : 'Baixar arquivo cifrado'}
      </Botao>
      {pronto && (
        <p className="m-0 text-sm text-sucesso" role="status">
          Pronto: {pronto.name}
        </p>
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
    </Cartao>
  );
}

// ─── Abrir pacote ────────────────────────────────────────────────────────────────────────────

function AbrirPacote() {
  const [arquivo, setArquivo] = useState<File>();
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string>();
  const [abrindo, setAbrindo] = useState(false);
  const [pacote, setPacote] = useState<PacoteSupervisao>();
  async function abrir() {
    if (!arquivo) return;
    setErro(undefined);
    setAbrindo(true);
    try {
      const { abrirPacote } = await carregarModulo(() => import('../app/supervisao'));
      setPacote(await abrirPacote(new Uint8Array(await arquivo.arrayBuffer()), senha));
    } catch (e) {
      setErro((e as Error).name === 'SenhaErrada' ? 'Senha errada.' : (e as Error).message);
    } finally {
      setAbrindo(false);
    }
  }
  return (
    <>
      <Cartao
        titulo="Abrir pacote recebido"
        info="Para a supervisora (ou para você conferir): o arquivo .psixia-supervisao abre aqui com a senha. Nada é guardado: fechar a tela apaga o que foi aberto."
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Arquivo
          <input
            type="file"
            accept=".psixia-supervisao,.solaf-supervisao,application/octet-stream"
            onChange={(e) => {
              setArquivo(e.target.files?.[0]);
              setPacote(undefined);
            }}
            className="text-sm"
          />
        </label>
        <CampoTexto
          rotulo="Senha"
          type="password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <Botao
          variante="primaria"
          className="w-fit"
          disabled={!arquivo || !senha || abrindo}
          onClick={() => void abrir()}
        >
          <FolderOpen size={16} aria-hidden />
          {abrindo ? 'Abrindo…' : 'Abrir'}
        </Botao>
        {erro && (
          <p className="m-0 text-sm text-perigo" role="alert">
            {erro}
          </p>
        )}
      </Cartao>
      {pacote && (
        <Cartao titulo={pacote.titulo}>
          <p className="m-0 text-xs text-texto-suave">Montado em {dataBr(pacote.montadoEm)}</p>
          {pacote.contexto.trim() && (
            <div className="flex flex-col gap-1">
              <h3 className="m-0 text-sm font-semibold">Para a supervisão</h3>
              <p className="m-0 text-sm leading-relaxed whitespace-pre-wrap">{pacote.contexto}</p>
            </div>
          )}
          {pacote.sessoes.map((s) => (
            <div key={s.rotulo} className="flex flex-col gap-1">
              <h3 className="m-0 text-sm font-semibold">{s.rotulo}</h3>
              <p className="m-0 text-sm leading-relaxed break-words whitespace-pre-wrap">
                {s.texto}
              </p>
            </div>
          ))}
        </Cartao>
      )}
    </>
  );
}

// ─── Horas de supervisão ─────────────────────────────────────────────────────────────────────

const horasEMin = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`;
};

function HorasSupervisao() {
  const [horas, setHoras] = useState<HoraSupervisao[]>();
  const [data, setData] = useState(hojeLocal());
  const [duracao, setDuracao] = useState('60');
  const [supervisora, setSupervisora] = useState('');
  const [modalidade, setModalidade] = useState<'individual' | 'grupo'>('individual');
  const [temas, setTemas] = useState('');
  const [erros, setErros] = useState<Record<string, string>>({});
  const recarregar = useCallback(() => pedir('listarHorasSupervisao', {}).then(setHoras), []);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  // Dois toques rápidos em "Registrar" gravavam a mesma supervisão duas vezes.
  const gravando = useRef(false);
  async function registrar() {
    if (gravando.current) return;
    gravando.current = true;
    try {
      await pedir('salvarHoraSupervisao', {
        id: null,
        dados: {
          data,
          duracaoMin: Number(duracao),
          supervisora: supervisora || null,
          modalidade,
          temas: temas || null,
        },
      });
      setErros({});
      setTemas('');
      await recarregar();
    } catch (e) {
      if (e instanceof ErroBanco) setErros(e.campos);
    } finally {
      gravando.current = false;
    }
  }
  async function excluir(h: HoraSupervisao) {
    if (!window.confirm(`Tirar a supervisão de ${dataBr(h.data)}?`)) return;
    await pedir('excluirHoraSupervisao', { id: h.id });
    await recarregar();
  }
  const ano = hojeLocal().slice(0, 4);
  const doAno = (horas ?? []).filter((h) => h.data.startsWith(ano));
  const totalAno = doAno.reduce((t, h) => t + h.duracaoMin, 0);
  const total = (horas ?? []).reduce((t, h) => t + h.duracaoMin, 0);
  return (
    <>
      <Cartao
        titulo="Registrar supervisão recebida"
        info="Um registro simples das horas de supervisão clínica, para a sua formação. Não escreva nome de paciente aqui. O que você paga pela supervisão fica no Financeiro."
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)]">
          <CampoTexto
            rotulo="Data"
            type="date"
            value={data}
            erro={erros.data}
            onChange={(e) => setData(e.target.value)}
            className="col-span-2 sm:col-span-1"
          />
          <CampoTexto
            rotulo="Minutos"
            inputMode="numeric"
            value={duracao}
            erro={erros.duracao}
            onChange={(e) => setDuracao(e.target.value)}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Modalidade</span>
            <Segmentado<'individual' | 'grupo'>
              rotulo="Modalidade"
              valor={modalidade}
              aoMudar={setModalidade}
              opcoes={[
                { valor: 'individual', rotulo: 'Individual' },
                { valor: 'grupo', rotulo: 'Em grupo' },
              ]}
            />
          </div>
        </div>
        <CampoTexto
          rotulo="Supervisora ou supervisor"
          value={supervisora}
          onChange={(e) => setSupervisora(e.target.value)}
        />
        <CampoArea
          rotulo="Temas"
          ajuda="Sem nome de paciente. Ex.: manejo de faltas, contratransferência."
          rows={2}
          value={temas}
          onChange={(e) => setTemas(e.target.value)}
        />
        <Botao variante="primaria" className="w-fit" onClick={() => void registrar()}>
          <Plus size={16} aria-hidden />
          Registrar
        </Botao>
      </Cartao>
      <Cartao titulo="Horas registradas">
        <dl className="m-0 grid grid-cols-2 gap-2.5">
          <div className="flex flex-col-reverse rounded-xl bg-superficie px-3 py-2.5">
            <dt className="text-xs text-texto-suave">em {ano}</dt>
            <dd className="m-0 text-lg font-bold tabular-nums">{horasEMin(totalAno)}</dd>
          </div>
          <div className="flex flex-col-reverse rounded-xl bg-superficie px-3 py-2.5">
            <dt className="text-xs text-texto-suave">no total</dt>
            <dd className="m-0 text-lg font-bold tabular-nums">{horasEMin(total)}</dd>
          </div>
        </dl>
        {horas && horas.length === 0 && (
          <p className="m-0 text-sm text-texto-suave">Nenhuma supervisão registrada.</p>
        )}
        <ul aria-label="Supervisões registradas" className="m-0 flex list-none flex-col p-0">
          {(horas ?? []).map((h) => (
            <li
              key={h.id}
              className="flex items-start gap-3 border-t border-borda-suave py-2.5 first:border-t-0"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold tabular-nums">
                  {dataBr(h.data)} · {horasEMin(h.duracaoMin)}
                  {h.modalidade && (
                    <Etiqueta>{h.modalidade === 'grupo' ? 'Em grupo' : 'Individual'}</Etiqueta>
                  )}
                </span>
                {(h.supervisora || h.temas) && (
                  <span className="text-xs break-words text-texto-suave">
                    {[h.supervisora, h.temas].filter(Boolean).join(' · ')}
                  </span>
                )}
              </div>
              <Botao
                variante="apagar"
                tamanho="pequeno"
                icone
                aria-label={`Tirar a supervisão de ${dataBr(h.data)}`}
                onClick={() => void excluir(h)}
              >
                <Trash2 size={14} aria-hidden />
              </Botao>
            </li>
          ))}
        </ul>
      </Cartao>
    </>
  );
}
