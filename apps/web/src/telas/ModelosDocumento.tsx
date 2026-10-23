// Configurações › Modelos de documento (Fase 5): o recibo e a declaração com o texto da psicóloga, e
// modelos novos (atestado, encaminhamento…) com campos que se preenchem sozinhos. No app antigo
// os textos eram fixos no código, no masculino e com 50 minutos fixos (mapa do legado §7.1).
import { hojeLocal } from '@psieasy/core';
import { Botao, CampoTexto } from '@psieasy/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { Archive, ChevronRight, FilePlus2, FileText, RotateCcw } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ModeloDocumento } from '../banco/modelosDocumento';
import type { FichaPaciente } from '../banco/pacientes';
import type { DadosProfissional } from '../banco/profissional';
import { corDocumento, emitirDoModelo, entregar, FaltaProfissional } from '../documentos/emitir';
import {
  CAMPOS,
  documentoDoModelo,
  MODELOS_PADRAO,
  type Profissional,
  preencher,
  type TipoModelo,
  valoresCampos,
} from '../documentos/textos';
import { CabecalhoInterno, Carregando } from './comum';

const FIXOS = [
  { id: 'recibo', nome: 'Recibo', sobre: 'Sai das sessões pagas' },
  { id: 'declaracao', nome: 'Declaração de comparecimento', sobre: 'Sai das sessões com presença' },
] as const;

export function TelaModelosDocumento() {
  const [modelos, setModelos] = useState<ModeloDocumento[]>();
  useEffect(() => {
    pedir('listarModelosDocumento', {}).then(setModelos);
  }, []);
  if (!modelos) return <Carregando />;
  const ativo = (tipo: string) => modelos.find((m) => m.tipo === tipo && !m.arquivado);
  const novos = modelos.filter((m) => m.tipo === 'documento');
  const linha =
    'flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie';
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Modelos de documento"
        acao={
          <Link
            to="/configuracoes/documentos/$id"
            params={{ id: 'novo' }}
            className="inline-flex h-10 items-center gap-1.5 rounded-ui bg-primaria px-3.5 text-sm font-semibold text-sobre-primaria no-underline hover:bg-primaria-forte"
          >
            <FilePlus2 size={16} aria-hidden />
            Novo modelo
          </Link>
        }
      />
      <ul aria-label="Modelos de documento" className="m-0 list-none p-0">
        {FIXOS.map((f) => (
          <li key={f.id}>
            <Link to="/configuracoes/documentos/$id" params={{ id: f.id }} className={linha}>
              <span className="flex flex-1 flex-col gap-px">
                <span className="text-sm font-semibold">{f.nome}</span>
                <span className="text-xs text-texto-suave">
                  {f.sobre} · {ativo(f.id) ? 'texto seu' : 'texto padrão do Psixia'}
                </span>
              </span>
              <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
            </Link>
          </li>
        ))}
        {novos.map((m) => (
          <li key={m.id}>
            <Link to="/configuracoes/documentos/$id" params={{ id: m.id }} className={linha}>
              <span className="flex flex-1 flex-col gap-px">
                <span className="text-sm font-semibold">{m.nome}</span>
                <span className="text-xs text-texto-suave">
                  {m.arquivado ? 'Arquivado' : 'Sai da ficha do paciente'} · versão {m.versao}
                </span>
              </span>
              <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
            </Link>
          </li>
        ))}
      </ul>
      <p className="m-0 px-4 py-4 text-xs text-texto-suave">
        Documentos já emitidos não mudam quando o modelo muda: cada um guarda o texto de quando foi
        feito.
      </p>
    </>
  );
}

const paraProfissional = (p: DadosProfissional | null): Profissional => ({
  nome: p?.nome || 'Seu nome',
  crp: p?.crp || '00/000000',
  cpf: p?.cpf ?? null,
  cidade: p?.cidade ?? null,
  uf: p?.uf ?? null,
  cnpj: p?.cnpj ?? null,
  telefone: p?.telefone ?? null,
  email: p?.email ?? null,
  logradouro: p?.logradouro ?? null,
  numero: p?.numero ?? null,
  cep: p?.cep ?? null,
});

// Paciente e sessões INVENTADOS, só para a prévia.
const PACIENTE_EXEMPLO = { nome: 'Paciente de Exemplo', cpf: null, nascimento: '1990-05-12' };
const SESSOES_EXEMPLO = [
  { data: '2026-10-07', hora_inicio: '14:00', duracao_min: 50, valor_centavos: 15000 },
  { data: '2026-10-14', hora_inicio: '14:00', duracao_min: 50, valor_centavos: 15000 },
];

export function TelaEditarModeloDocumento({ id }: { id: string }) {
  const navegar = useNavigate();
  const fixo = id === 'recibo' || id === 'declaracao' ? id : null;
  const [modelo, setModelo] = useState<ModeloDocumento | null>();
  const [nome, setNome] = useState('');
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [profissional, setProfissional] = useState<Profissional>(paraProfissional(null));
  const [erros, setErros] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<string>();
  const [gravando, setGravando] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  // Onde o cursor fica depois de pôr um campo; aplicado logo depois de desenhar, antes da próxima
  // tecla (com requestAnimationFrame, quem digita rápido via o cursor pular para trás).
  const cursor = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = area.current;
    if (cursor.current === null || !el) return;
    el.focus();
    el.setSelectionRange(cursor.current, cursor.current);
    cursor.current = null;
  });

  useEffect(() => {
    pedir('obterProfissional', {}).then((p) => setProfissional(paraProfissional(p)));
    const carregar = fixo
      ? pedir('modeloDocumentoAtivo', { tipo: fixo })
      : id === 'novo'
        ? Promise.resolve(null)
        : pedir('obterModeloDocumento', { id });
    carregar.then((m) => {
      setModelo(m);
      const base = m ?? (fixo ? MODELOS_PADRAO[fixo] : { titulo: '', texto: '' });
      setNome(m?.nome ?? '');
      setTitulo(base.titulo);
      setTexto(base.texto);
    });
  }, [id, fixo]);

  if (modelo === undefined) return <Carregando />;
  const tipo: TipoModelo = fixo ?? 'documento';
  const campos = CAMPOS.filter((c) => fixo || !c.sessao);
  const sessoesExemplo =
    fixo === 'declaracao' ? SESSOES_EXEMPLO.slice(1) : fixo ? SESSOES_EXEMPLO : [];
  const valores = valoresCampos(profissional, PACIENTE_EXEMPLO, sessoesExemplo, hojeLocal());
  const nomeTela = fixo
    ? FIXOS.find((f) => f.id === fixo)?.nome
    : modelo
      ? modelo.nome
      : 'Novo modelo';

  function inserir(campo: string) {
    const el = area.current;
    const marca = `{${campo}}`;
    const inicio = el?.selectionStart ?? texto.length;
    const fim = el?.selectionEnd ?? texto.length;
    cursor.current = inicio + marca.length;
    setTexto(texto.slice(0, inicio) + marca + texto.slice(fim));
  }

  async function salvar() {
    setGravando(true);
    setErros({});
    setAviso(undefined);
    try {
      const novoId = await pedir('salvarModeloDocumento', {
        dados: { tipo, nome, titulo, texto },
        ...(modelo ? { id: modelo.id } : {}),
      });
      if (id === 'novo')
        await navegar({ to: '/configuracoes/documentos/$id', params: { id: novoId } });
      else {
        setModelo(await pedir('obterModeloDocumento', { id: novoId }));
        setAviso('Modelo salvo. Os próximos documentos saem com este texto.');
      }
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'invalido') setErros(e.campos);
      else throw e;
    } finally {
      setGravando(false);
    }
  }

  async function voltarAoPadrao() {
    if (!modelo || !fixo) return;
    await pedir('arquivarModeloDocumento', { id: modelo.id, arquivar: true });
    setModelo(null);
    setTitulo(MODELOS_PADRAO[fixo].titulo);
    setTexto(MODELOS_PADRAO[fixo].texto);
    setAviso('Voltou ao texto padrão do Psixia.');
  }

  async function arquivar(arquivar: boolean) {
    if (!modelo) return;
    await pedir('arquivarModeloDocumento', { id: modelo.id, arquivar });
    setModelo({ ...modelo, arquivado: arquivar });
  }

  async function verPdf() {
    setAviso(undefined);
    try {
      const dados = {
        ...documentoDoModelo(
          tipo,
          { titulo, texto },
          profissional,
          PACIENTE_EXEMPLO,
          sessoesExemplo,
          hojeLocal(),
        ),
        ...(await corDocumento()),
      };
      const [{ gerarPdf }, imagens] = await Promise.all([
        import('../documentos/pdf'),
        pedir('obterImagens', {}),
      ]);
      const pdf = await gerarPdf(dados, imagens);
      await entregar(
        new File([pdf as BlobPart], 'Modelo de exemplo.pdf', { type: 'application/pdf' }),
      );
    } catch (e) {
      setAviso((e as Error).message);
    }
  }

  const previa = preencher(texto, valores);
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Modelos de documento', link: { to: '/configuracoes/documentos' } }}
        titulo={nomeTela ?? 'Modelo'}
        subtitulo={
          fixo
            ? modelo
              ? `Texto seu · versão ${modelo.versao}`
              : 'Texto padrão do Psixia: mude e salve para usar o seu'
            : modelo
              ? `Versão ${modelo.versao}${modelo.arquivado ? ' · arquivado' : ''}`
              : 'Atestado, encaminhamento, contrato… Sai da ficha do paciente.'
        }
      />
      <div className="flex flex-col gap-4 px-4 py-4">
        {!fixo && (
          <CampoTexto
            rotulo="Nome do modelo"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Atestado"
            {...(erros.nome ? { erro: erros.nome } : {})}
          />
        )}
        <CampoTexto
          rotulo="Título no papel"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          {...(erros.titulo ? { erro: erros.titulo } : {})}
        />
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Texto
          <textarea
            ref={area}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={8}
            aria-invalid={!!erros.texto}
            className="rounded-ui border border-borda bg-superficie px-3 py-2 text-sm leading-relaxed font-normal"
          />
          {erros.texto && (
            <span className="text-xs text-perigo" role="alert">
              {erros.texto}
            </span>
          )}
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-texto-suave">
            Toque num campo para pôr no texto onde está o cursor. Linha em branco separa parágrafos.
          </span>
          {/* biome-ignore lint/a11y/useSemanticElements: botões que põem campos no texto */}
          <div role="group" aria-label="Campos" className="flex flex-wrap gap-1.5">
            {campos.map((c) => (
              <button
                key={c.campo}
                type="button"
                title={`{${c.campo}}`}
                onClick={() => inserir(c.campo)}
                className="h-8 rounded-full border border-borda bg-superficie-elevada px-3 text-xs hover:border-primaria hover:text-primaria"
              >
                {c.rotulo}
              </button>
            ))}
          </div>
        </div>

        <section aria-label="Prévia" className="flex flex-col gap-2">
          <h2 className="m-0 text-sm font-semibold">Prévia (paciente inventado)</h2>
          <div className="rounded-ui border border-borda bg-white p-4 text-[#111827]">
            <p className="m-0 mb-3 text-center text-sm font-bold uppercase text-primaria">
              {preencher(titulo, valores)}
            </p>
            {previa.split(/\n\s*\n/).map((p, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: parágrafos da prévia, só leitura
              <p key={i} className="m-0 mb-2 text-sm leading-relaxed whitespace-pre-line">
                {p}
              </p>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap gap-2">
          <Botao variante="primaria" onClick={() => void salvar()} disabled={gravando}>
            Salvar modelo
          </Botao>
          <Botao onClick={() => void verPdf()}>
            <FileText size={16} aria-hidden />
            Ver PDF de exemplo
          </Botao>
          {fixo && modelo && (
            <Botao variante="fantasma" onClick={() => void voltarAoPadrao()}>
              <RotateCcw size={16} aria-hidden />
              Voltar ao texto padrão
            </Botao>
          )}
          {!fixo && modelo && (
            <Botao variante="fantasma" onClick={() => void arquivar(!modelo.arquivado)}>
              <Archive size={16} aria-hidden />
              {modelo.arquivado ? 'Desarquivar' : 'Arquivar'}
            </Botao>
          )}
        </div>
        {aviso && (
          <p className="m-0 text-sm text-texto-suave" role="status">
            {aviso}
          </p>
        )}
      </div>
    </>
  );
}

/** Na ficha: emitir um documento de modelo novo (atestado, encaminhamento…) para o paciente. */
export function DocumentosDoPaciente({ ficha }: { ficha: FichaPaciente }) {
  const [modelos, setModelos] = useState<ModeloDocumento[]>([]);
  const [gerando, setGerando] = useState<string>();
  const [pronto, setPronto] = useState<{ numero: string; arquivo: File }>();
  const [erro, setErro] = useState<{ texto: string; semProfissional: boolean }>();
  useEffect(() => {
    pedir('listarModelosDocumento', {}).then((ms) =>
      setModelos(ms.filter((m) => m.tipo === 'documento' && !m.arquivado)),
    );
  }, []);

  async function emitir(m: ModeloDocumento) {
    setGerando(m.id);
    setErro(undefined);
    setPronto(undefined);
    try {
      setPronto(await emitirDoModelo(m.id, ficha));
    } catch (e) {
      setErro({ texto: (e as Error).message, semProfissional: e instanceof FaltaProfissional });
    } finally {
      setGerando(undefined);
    }
  }

  return (
    <section
      aria-label="Outros documentos"
      className="flex flex-col gap-2 border-t border-borda px-4 py-4"
    >
      <h2 className="m-0 text-sm font-semibold">Outros documentos</h2>
      {modelos.length === 0 ? (
        <p className="m-0 text-xs text-texto-suave">
          Atestado, encaminhamento e outros documentos seus saem daqui.{' '}
          <Link to="/configuracoes/documentos" className="text-primaria">
            Criar um modelo
          </Link>
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {modelos.map((m) => (
            <Botao key={m.id} disabled={gerando !== undefined} onClick={() => void emitir(m)}>
              <FileText size={16} aria-hidden />
              {gerando === m.id ? 'Gerando…' : m.nome}
            </Botao>
          ))}
        </div>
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
