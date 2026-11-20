// Configurações > Tipos de paciente e convênios (pedido do Bruno, 28/10). Em cima, os tipos de
// paciente: Particular, Convênio, Plataforma e Outro já vêm prontos, e a psicóloga cria outros. Os
// tipos "com cadastro" ganham, embaixo, a lista dos convênios ou plataformas, cada um com a
// mensalidade e o desconto sobre a sessão: o custo de aquisição de cliente do Financeiro e do Painel.
import { dataBr, formatarReais, hojeLocal, lerReais } from '@psixia/core';
import { Botao, CampoTexto, estiloBotao, Info } from '@psixia/ui';
import { Building2, PenLine, Plus, Tags, Trash2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { Convenio, DadosConvenio, TipoPaciente } from '../banco/convenios';
import { SecaoAutorizacoes } from './AutorizacoesConvenio';
import { CabecalhoInterno } from './comum';
import { reais } from './FormPaciente';

const porcentoTexto = (p: number | null) => (p === null ? '' : String(p).replace('.', ','));

/** "12,5" ou "12.5%" → 12.5; vazio → null; `undefined` quando não é número. */
export function lerPorcento(texto: string): number | null | undefined {
  const t = texto.trim().replace('%', '').replace(',', '.').trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

export function TelaConvenios() {
  const { atendimento, recarregar } = useSessao();
  const { tipos, convenios, pacientesPorTipo } = atendimento;
  const [erroTipos, setErroTipos] = useState<string>();

  async function gravarTipos(novos: TipoPaciente[]) {
    setErroTipos(undefined);
    try {
      await pedir('salvarTiposPaciente', { tipos: novos });
      await recarregar();
      return true;
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'invalido') {
        setErroTipos(e.campos.tipos ?? e.message);
        return false;
      }
      throw e;
    }
  }

  const comCadastro = tipos.filter((t) => t.cadastro);
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Tipos de paciente e convênios"
        info="Por onde cada paciente chega e quanto custa recebê-lo."
      />
      <div className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6">
        <Secao
          icone={Tags}
          titulo="Tipos de paciente"
          info="Escolhido no cadastro de cada paciente. Quem veio do app antigo começa como Particular."
        >
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Tipos de paciente">
            {tipos.map((t) => (
              <LinhaTipo
                key={t.id}
                tipo={t}
                pacientes={pacientesPorTipo[t.id] ?? 0}
                aoMudar={(novo) => gravarTipos(tipos.map((x) => (x.id === t.id ? novo : x)))}
                {...(t.id === 'particular'
                  ? {}
                  : { aoApagar: () => void gravarTipos(tipos.filter((x) => x.id !== t.id)) })}
              />
            ))}
          </ul>
          {erroTipos && (
            <p role="alert" className="m-0 text-sm text-perigo">
              {erroTipos}
            </p>
          )}
          <NovoTipo aoCriar={(t) => gravarTipos([...tipos, t])} />
        </Secao>

        {comCadastro.map((t) => (
          <SecaoConvenios
            key={t.id}
            tipo={t}
            convenios={convenios.filter((c) => c.tipo === t.id)}
            aoGravar={recarregar}
          />
        ))}

        {/* Grupo F (06/11): autorizações (guias e senhas) e a exportação TISS. */}
        <SecaoAutorizacoes />
      </div>
    </>
  );
}

function Secao({
  icone: Icone,
  titulo,
  info,
  acao,
  children,
}: {
  icone: typeof Tags;
  titulo: string;
  info?: ReactNode;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <header className="flex items-center gap-2">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
        >
          <Icone size={16} />
        </span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <h2 className="m-0 text-base font-semibold">{titulo}</h2>
          {info && <Info rotulo={`Sobre: ${titulo}`}>{info}</Info>}
        </div>
        {acao}
      </header>
      {children}
    </section>
  );
}

function CaixaCadastro({ marcado, aoMudar }: { marcado: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={marcado}
        onChange={(e) => aoMudar(e.target.checked)}
        className="size-4 accent-[var(--primaria)]"
      />
      Tem convênios ou plataformas (mensalidade e desconto)
    </label>
  );
}

function LinhaTipo({
  tipo,
  pacientes,
  aoMudar,
  aoApagar,
}: {
  tipo: TipoPaciente;
  pacientes: number;
  aoMudar: (t: TipoPaciente) => Promise<boolean>;
  aoApagar?: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState(tipo.nome);
  const [cadastro, setCadastro] = useState(tipo.cadastro);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (await aoMudar({ ...tipo, nome, cadastro })) setEditando(false);
  }

  if (editando)
    return (
      <li className="border-t border-borda-suave py-3">
        <form onSubmit={(e) => void salvar(e)} className="flex flex-col gap-3">
          <CampoTexto
            rotulo="Nome do tipo"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
          <CaixaCadastro marcado={cadastro} aoMudar={setCadastro} />
          <div className="flex justify-end gap-2">
            <Botao
              onClick={() => {
                setNome(tipo.nome);
                setCadastro(tipo.cadastro);
                setEditando(false);
              }}
            >
              Cancelar
            </Botao>
            <Botao type="submit" variante="primaria">
              Salvar
            </Botao>
          </div>
        </form>
      </li>
    );
  return (
    <li className="flex items-center gap-2 border-t border-borda-suave py-2.5">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold">{tipo.nome}</span>
        <span className="text-xs text-texto-suave">
          {pacientes} {pacientes === 1 ? 'paciente' : 'pacientes'}
          {tipo.cadastro ? ' · com cadastro de convênios' : ''}
        </span>
      </span>
      <button
        type="button"
        aria-label={`Editar ${tipo.nome}`}
        onClick={() => setEditando(true)}
        className={estiloBotao({ variante: 'fantasma', tamanho: 'medio', icone: true })}
      >
        <PenLine size={16} aria-hidden />
      </button>
      {aoApagar && (
        <button
          type="button"
          aria-label={`Apagar ${tipo.nome}`}
          onClick={aoApagar}
          className={estiloBotao({ variante: 'apagar', tamanho: 'medio', icone: true })}
        >
          <Trash2 size={16} aria-hidden />
        </button>
      )}
    </li>
  );
}

function NovoTipo({ aoCriar }: { aoCriar: (t: TipoPaciente) => Promise<boolean> }) {
  const [nome, setNome] = useState('');
  const [cadastro, setCadastro] = useState(false);
  async function criar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    if (await aoCriar({ id: '', nome, cadastro })) {
      setNome('');
      setCadastro(false);
    }
  }
  return (
    <form
      onSubmit={(e) => void criar(e)}
      className="flex flex-col gap-2 border-t border-borda-suave pt-3"
    >
      <div className="flex items-end gap-2">
        <CampoTexto
          rotulo="Novo tipo"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder="Ex.: Empresa parceira, Clínica-escola"
          className="min-w-0 flex-1"
        />
        <Botao type="submit" variante="primaria" disabled={!nome.trim()}>
          <Plus size={16} aria-hidden />
          Adicionar
        </Botao>
      </div>
      <CaixaCadastro marcado={cadastro} aoMudar={setCadastro} />
    </form>
  );
}

function SecaoConvenios({
  tipo,
  convenios,
  aoGravar,
}: {
  tipo: TipoPaciente;
  convenios: Convenio[];
  aoGravar: () => Promise<void>;
}) {
  const [novo, setNovo] = useState(false);
  return (
    <Secao
      icone={Building2}
      titulo={
        tipo.id === 'convenio' ? 'Convênios' : tipo.id === 'plataforma' ? 'Plataformas' : tipo.nome
      }
      info='A mensalidade conta em cada mês entre "Desde" e "Até"; o desconto, em cada sessão paga ou a receber de paciente ligado ao convênio nesse intervalo. Os dois entram como custo de aquisição de cliente no Financeiro e no Painel e saem do faturado para dar o líquido.'
      acao={
        !novo && (
          <Botao onClick={() => setNovo(true)}>
            <Plus size={16} aria-hidden />
            Cadastrar
          </Botao>
        )
      }
    >
      {novo && (
        <FormConvenio
          tipo={tipo}
          aoFechar={() => setNovo(false)}
          aoGravar={async () => {
            setNovo(false);
            await aoGravar();
          }}
        />
      )}
      {convenios.length === 0 && !novo ? (
        <p className="m-0 text-sm text-texto-suave">
          Nenhum cadastro ainda. Toque em Cadastrar para dizer o nome, a mensalidade e o desconto.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label={`Cadastros de ${tipo.nome}`}>
          {convenios.map((c) => (
            <LinhaConvenio key={c.id} tipo={tipo} convenio={c} aoGravar={aoGravar} />
          ))}
        </ul>
      )}
    </Secao>
  );
}

function resumoConvenio(c: Convenio): string {
  const partes = [
    c.mensalidade_centavos ? `${formatarReais(c.mensalidade_centavos)} por mês` : 'sem mensalidade',
    c.desconto_percentual
      ? `${porcentoTexto(c.desconto_percentual)}% de cada sessão`
      : 'sem desconto',
    `desde ${dataBr(c.inicio)}`,
  ];
  if (c.fim) partes.push(`até ${dataBr(c.fim)}`);
  return partes.join(' · ');
}

function LinhaConvenio({
  tipo,
  convenio: c,
  aoGravar,
}: {
  tipo: TipoPaciente;
  convenio: Convenio;
  aoGravar: () => Promise<void>;
}) {
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState<string>();
  async function apagar() {
    setErro(undefined);
    try {
      await pedir('excluirConvenio', { id: c.id });
      await aoGravar();
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'invalido')
        setErro(e.campos.convenio ?? e.message);
      else throw e;
    }
  }
  if (editando)
    return (
      <li className="border-t border-borda-suave py-3">
        <FormConvenio
          tipo={tipo}
          convenio={c}
          aoFechar={() => setEditando(false)}
          aoGravar={async () => {
            setEditando(false);
            await aoGravar();
          }}
        />
      </li>
    );
  return (
    <li className="flex flex-col gap-1 border-t border-borda-suave py-2.5">
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold">
            {c.nome}
            {c.fim && c.fim < hojeLocal() && (
              <span className="ml-2 text-xs font-normal text-texto-fraco">encerrado</span>
            )}
          </span>
          <span className="text-xs text-texto-suave">
            {resumoConvenio(c)} · {c.pacientes} {c.pacientes === 1 ? 'paciente' : 'pacientes'}
          </span>
        </span>
        <button
          type="button"
          aria-label={`Editar ${c.nome}`}
          onClick={() => setEditando(true)}
          className={estiloBotao({ variante: 'fantasma', tamanho: 'medio', icone: true })}
        >
          <PenLine size={16} aria-hidden />
        </button>
        <button
          type="button"
          aria-label={`Apagar ${c.nome}`}
          onClick={() => void apagar()}
          className={estiloBotao({ variante: 'apagar', tamanho: 'medio', icone: true })}
        >
          <Trash2 size={16} aria-hidden />
        </button>
      </div>
      {erro && (
        <p role="alert" className="m-0 text-xs text-perigo">
          {erro}
        </p>
      )}
    </li>
  );
}

function FormConvenio({
  tipo,
  convenio,
  aoFechar,
  aoGravar,
}: {
  tipo: TipoPaciente;
  convenio?: Convenio;
  aoFechar: () => void;
  aoGravar: () => Promise<void>;
}) {
  const [nome, setNome] = useState(convenio?.nome ?? '');
  const [mensalidade, setMensalidade] = useState(reais(convenio?.mensalidade_centavos ?? null));
  const [desconto, setDesconto] = useState(porcentoTexto(convenio?.desconto_percentual ?? null));
  const [inicio, setInicio] = useState(convenio?.inicio ?? hojeLocal());
  const [fim, setFim] = useState(convenio?.fim ?? '');
  // Grupo F (06/11): para a guia TISS.
  const [registroAns, setRegistroAns] = useState(convenio?.registro_ans ?? '');
  const [codigoPrestador, setCodigoPrestador] = useState(convenio?.codigo_prestador ?? '');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const m = mensalidade.trim() ? lerReais(mensalidade) : null;
    const p = lerPorcento(desconto);
    const locais: Record<string, string> = {};
    if (mensalidade.trim() && m === null)
      locais.mensalidade_centavos = 'Valor inválido. Ex.: 89,90';
    if (p === undefined) locais.desconto_percentual = 'Digite só o número. Ex.: 12,5';
    if (Object.keys(locais).length) {
      setErros(locais);
      return;
    }
    const dados: DadosConvenio = {
      nome,
      tipo: tipo.id,
      mensalidade_centavos: m,
      desconto_percentual: p ?? null,
      inicio,
      fim: fim || null,
      registro_ans: registroAns || null,
      codigo_prestador: codigoPrestador || null,
    };
    setGravando(true);
    try {
      await pedir('salvarConvenio', { id: convenio?.id ?? null, dados });
      await aoGravar();
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') setErros(erro.campos);
      else throw erro;
    } finally {
      setGravando(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void salvar(e)}
      noValidate
      aria-label={convenio ? `Editar ${convenio.nome}` : `Novo cadastro de ${tipo.nome}`}
      className="flex flex-col gap-3 rounded-ui bg-superficie p-3"
    >
      <CampoTexto
        rotulo="Nome"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        erro={erros.nome}
        placeholder={tipo.id === 'plataforma' ? 'Ex.: Zenklub, Psicologia Viva' : 'Ex.: Unimed'}
        autoComplete="off"
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CampoTexto
          rotulo="Mensalidade (R$)"
          inputMode="decimal"
          value={mensalidade}
          onChange={(e) => setMensalidade(e.target.value)}
          erro={erros.mensalidade_centavos}
          placeholder="0,00"
          ajuda="Quanto você paga por mês para estar nele."
        />
        <CampoTexto
          rotulo="Desconto sobre a sessão (%)"
          inputMode="decimal"
          value={desconto}
          onChange={(e) => setDesconto(e.target.value)}
          erro={erros.desconto_percentual}
          placeholder="0"
          ajuda="Quanto ele fica do valor de cada sessão."
        />
        <CampoTexto
          rotulo="Desde"
          type="date"
          value={inicio}
          onChange={(e) => setInicio(e.target.value)}
          erro={erros.inicio}
        />
        <CampoTexto
          rotulo="Até (se você saiu)"
          type="date"
          value={fim}
          onChange={(e) => setFim(e.target.value)}
          erro={erros.fim}
        />
        {tipo.id !== 'plataforma' && (
          <>
            <CampoTexto
              rotulo="Registro na ANS"
              inputMode="numeric"
              value={registroAns}
              onChange={(e) => setRegistroAns(e.target.value.replace(/\D/g, '').slice(0, 6))}
              erro={erros.registro_ans}
              placeholder="000000"
              ajuda="Os 6 números do registro da operadora na ANS (aparece na carteirinha e no site do convênio). Só é preciso para exportar a guia TISS."
            />
            <CampoTexto
              rotulo="Seu código no convênio"
              value={codigoPrestador}
              onChange={(e) => setCodigoPrestador(e.target.value)}
              erro={erros.codigo_prestador}
              ajuda="O código de prestador que o convênio deu a você no credenciamento. Só é preciso para exportar a guia TISS."
            />
          </>
        )}
      </div>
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
