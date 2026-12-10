// Cadastro e edição do paciente. Cadastro rápido (item 9 do relatório de usabilidade, Bruno 06/11):
// nome, CPF, e-mail e celular são obrigatórios e ficam em cima; o resto vai em "Mais dados", que
// pode ficar para depois. Quem veio do app antigo sem e-mail ou celular continua editável sem eles.
import {
  filtrarEmail,
  filtrarNome,
  filtrarTexto,
  formatarCpf,
  hojeLocal,
  juntarNaturalidade,
  LIMITES,
  lerNaturalidade,
  lerReais,
  mascararCpf,
  mascararTelefone,
  NACIONALIDADES,
  UFS,
} from '@psixia/core';
import { Botao, CampoEscolha, CampoTexto, Segmentado } from '@psixia/ui';
import { useNavigate } from '@tanstack/react-router';
import { ChevronDown } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useFicha } from '../app/ficha';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { StatusPaciente } from '../banco/consultas';
import { TIPO_PADRAO, type TipoPaciente } from '../banco/convenios';
import type { DadosPaciente, FichaPaciente } from '../banco/pacientes';
import { CabecalhoInterno, Carregando, NaoEncontrado } from './comum';

export const SEXOS = ['Feminino', 'Masculino', 'Não-binário', 'Outro', 'Prefere não dizer'];
// As mesmas do app antigo.
export const ESCOLARIDADES = [
  'Fundamental',
  'Médio',
  'Superior',
  'Pós-graduação',
  'Mestrado',
  'Doutorado',
];

/** Tudo como texto, do jeito que está nos campos. */
export type Campos = Record<
  Exclude<keyof DadosPaciente, 'status' | 'valor_sessao_centavos'>,
  string
> & {
  valor: string;
  status: StatusPaciente;
};

export const reais = (c: number | null) =>
  c === null ? '' : (c / 100).toFixed(2).replace('.', ',');

export function camposDe(f?: FichaPaciente): Campos {
  return {
    nome: f?.nome ?? '',
    // O 01/01/2000 padrão do app antigo não aparece como se fosse a data certa.
    nascimento: f?.nascimento_confirmado ? (f.nascimento ?? '') : '',
    sexo: f?.sexo ?? '',
    escolaridade: f?.escolaridade ?? '',
    formacao: f?.formacao ?? '',
    profissao: f?.profissao ?? '',
    nacionalidade: f?.nacionalidade ?? '',
    naturalidade: f?.naturalidade ?? '',
    cpf: f?.cpf ? formatarCpf(f.cpf) : '',
    email: f?.email ?? '',
    celular: f?.celular ?? '',
    valor: reais(f?.valor_sessao_centavos ?? null),
    status: f?.status ?? 'ativo',
    contato_nome: f?.contato_nome ?? '',
    contato_telefone: f?.contato_telefone ?? '',
    tipo: f?.tipo ?? '',
    convenio_id: f?.convenio_id ?? '',
    pagador_nome: f?.pagador_nome ?? '',
    pagador_cpf: f?.pagador_cpf ? formatarCpf(f.pagador_cpf) : '',
  };
}

export const opcoes = (lista: string[], atual: string) => [
  { valor: '', rotulo: 'Não informado' },
  ...[...lista, ...(atual && !lista.includes(atual) ? [atual] : [])].map((v) => ({
    valor: v,
    rotulo: v,
  })),
];

/** Os campos de texto viram dados para gravar; `null` quando o valor da sessão não é número. */
export function dadosDe(c: Campos): DadosPaciente | null {
  const valor = c.valor.trim() ? lerReais(c.valor) : null;
  if (c.valor.trim() && valor === null) return null;
  const { valor: _, ...resto } = c;
  return { ...resto, nascimento: c.nascimento || null, valor_sessao_centavos: valor };
}

/**
 * Os blocos do cadastro, na ordem em que se conhece a pessoa (pedido do Bruno, 25/10): quem é,
 * de onde vem, o que faz, como falar com ela, quem chamar numa emergência e o atendimento.
 */
export const BLOCOS_CADASTRO = [
  { id: 'identificacao', titulo: 'Identificação', campos: ['nome', 'nascimento', 'sexo', 'cpf'] },
  { id: 'origem', titulo: 'Origem', campos: ['nacionalidade', 'naturalidade'] },
  {
    id: 'formacao',
    titulo: 'Formação e trabalho',
    campos: ['escolaridade', 'formacao', 'profissao'],
  },
  { id: 'contato', titulo: 'Contato', campos: ['celular', 'email'] },
  {
    id: 'emergencia',
    titulo: 'Contato de emergência',
    campos: ['contato_nome', 'contato_telefone'],
  },
  {
    id: 'atendimento',
    titulo: 'Atendimento',
    campos: ['status', 'tipo', 'convenio_id', 'valor'],
  },
  // Grupo fiscal (06/11): o responsável que paga, para o recibo do Receita Saúde.
  { id: 'pagador', titulo: 'Quem paga', campos: ['pagador_nome', 'pagador_cpf'] },
] as const satisfies readonly { id: string; titulo: string; campos: readonly (keyof Campos)[] }[];

/** O convênio só aparece quando o tipo escolhido tem cadastro (Convênio, Plataforma). */
export function campoVisivel(k: keyof Campos, c: Campos, tipos: readonly TipoPaciente[]) {
  // O CPF de quem paga só aparece depois do nome: na maioria dos cadastros quem paga é o paciente.
  if (k === 'pagador_cpf') return !!(c.pagador_nome.trim() || c.pagador_cpf);
  if (k !== 'convenio_id') return true;
  return tipos.find((t) => t.id === (c.tipo || TIPO_PADRAO))?.cadastro === true;
}

function CampoTipo({
  c,
  setC,
  erros,
}: {
  c: Campos;
  setC: (f: (atual: Campos) => Campos) => void;
  erros: Record<string, string>;
}) {
  const { tipos } = useSessao().atendimento;
  return (
    <CampoEscolha
      rotulo="Tipo de paciente"
      value={c.tipo || TIPO_PADRAO}
      onChange={(e) => {
        const tipo = e.target.value;
        // Trocou de tipo: o convênio de antes não vale mais.
        setC((atual) => ({
          ...atual,
          tipo,
          convenio_id: tipo === atual.tipo ? atual.convenio_id : '',
        }));
      }}
      erro={erros.tipo}
      opcoes={tipos.map((t) => ({ valor: t.id, rotulo: t.nome }))}
    />
  );
}

function CampoConvenio({
  c,
  setC,
  erros,
}: {
  c: Campos;
  setC: (f: (atual: Campos) => Campos) => void;
  erros: Record<string, string>;
}) {
  const { tipos, convenios } = useSessao().atendimento;
  const tipo = tipos.find((t) => t.id === (c.tipo || TIPO_PADRAO));
  if (!tipo?.cadastro) return null;
  const doTipo = convenios.filter((x) => x.tipo === tipo.id);
  return (
    <CampoEscolha
      rotulo={
        tipo.id === 'convenio'
          ? 'Qual convênio'
          : tipo.id === 'plataforma'
            ? 'Qual plataforma'
            : `Qual ${tipo.nome.toLocaleLowerCase('pt-BR')}`
      }
      value={c.convenio_id}
      onChange={(e) => setC((atual) => ({ ...atual, convenio_id: e.target.value }))}
      erro={erros.convenio_id}
      ajuda={
        doTipo.length
          ? 'A mensalidade e o desconto dele entram como custo no Financeiro.'
          : 'Nenhum cadastrado: cadastre em Configurações > Tipos de paciente e convênios.'
      }
      opcoes={[
        { valor: '', rotulo: 'Não informado' },
        ...doTipo.map((x) => ({ valor: x.id, rotulo: x.nome })),
      ]}
    />
  );
}

/**
 * Naturalidade em duas partes (01/11): a cidade (só letras) e o estado (lista das 27 UFs, ou
 * "Exterior" em branco). Grava `Cidade - UF`; a cidade sozinha, como no app antigo, continua valendo.
 * A cidade fica num estado próprio para o espaço entre as palavras não sumir enquanto se digita.
 */
function CampoNaturalidade({
  valor,
  aoMudar,
  erro,
}: {
  valor: string;
  aoMudar: (e: { target: { value: string } }) => void;
  erro?: string | undefined;
}) {
  const [partes, setPartes] = useState(() => lerNaturalidade(valor));
  const mudar = (p: { cidade: string; uf: string }) => {
    setPartes(p);
    aoMudar({ target: { value: juntarNaturalidade(p.cidade, p.uf) } });
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2 [&>*]:min-w-0 [&_select]:w-full">
      <CampoTexto
        rotulo="Naturalidade (cidade)"
        value={partes.cidade}
        onChange={(e) => mudar({ ...partes, cidade: filtrarNome(e.target.value, LIMITES.texto) })}
        maxLength={LIMITES.texto}
        erro={erro}
      />
      <CampoEscolha
        rotulo="Estado"
        value={partes.uf}
        onChange={(e) => mudar({ ...partes, uf: e.target.value })}
        opcoes={[{ valor: '', rotulo: '—' }, ...UFS.map((u) => ({ valor: u, rotulo: u }))]}
      />
    </div>
  );
}

/** Um campo do cadastro, do jeito certo para cada tipo. */
export function CampoCadastro({
  k,
  c,
  setC,
  erros,
  ficha,
}: {
  k: keyof Campos;
  c: Campos;
  setC: (f: (atual: Campos) => Campos) => void;
  erros: Record<string, string>;
  ficha?: FichaPaciente | undefined;
}) {
  const mudar = (e: { target: { value: string } }) =>
    setC((atual) => ({ ...atual, [k]: e.target.value }));
  /** Formatos fixos (01/11): o que não cabe no formato some enquanto se digita. */
  const filtrado = (f: (t: string) => string) => (e: { target: { value: string } }) =>
    mudar({ target: { value: f(e.target.value) } });
  switch (k) {
    case 'nome':
      return (
        <CampoTexto
          rotulo="Nome completo"
          value={c.nome}
          onChange={filtrado((t) => filtrarNome(t))}
          maxLength={LIMITES.nome}
          erro={erros.nome}
          autoComplete="off"
          required
        />
      );
    case 'nascimento':
      return (
        <CampoTexto
          rotulo="Nascimento"
          type="date"
          value={c.nascimento}
          onChange={mudar}
          erro={erros.nascimento}
          {...(ficha?.nascimento && !ficha.nascimento_confirmado
            ? { ajuda: 'O app antigo guardava 01/01/2000 quando ficava em branco.' }
            : {})}
        />
      );
    case 'sexo':
      return (
        <CampoEscolha
          rotulo="Sexo"
          value={c.sexo}
          onChange={mudar}
          opcoes={opcoes(SEXOS, c.sexo)}
        />
      );
    case 'cpf':
      return (
        <CampoTexto
          rotulo="CPF"
          inputMode="numeric"
          autoComplete="off"
          value={c.cpf}
          onChange={(e) => mudar({ target: { value: mascararCpf(e.target.value) } })}
          erro={erros.cpf}
          placeholder="000.000.000-00"
          ajuda="Obrigatório, menos para estrangeiros: escolha a nacionalidade em Mais dados."
        />
      );
    case 'nacionalidade':
      return (
        <CampoEscolha
          rotulo="Nacionalidade"
          value={c.nacionalidade}
          onChange={mudar}
          opcoes={opcoes([...NACIONALIDADES], c.nacionalidade)}
          erro={erros.nacionalidade}
        />
      );
    case 'naturalidade':
      return <CampoNaturalidade valor={c.naturalidade} aoMudar={mudar} erro={erros.naturalidade} />;
    case 'escolaridade':
      return (
        <CampoEscolha
          rotulo="Escolaridade"
          value={c.escolaridade}
          onChange={mudar}
          opcoes={opcoes(ESCOLARIDADES, c.escolaridade)}
        />
      );
    case 'formacao':
      return (
        <CampoTexto
          rotulo="Formação"
          value={c.formacao}
          onChange={filtrado((t) => filtrarTexto(t))}
          maxLength={LIMITES.texto}
          erro={erros.formacao}
        />
      );
    case 'profissao':
      return (
        <CampoTexto
          rotulo="Profissão"
          value={c.profissao}
          onChange={filtrado((t) => filtrarTexto(t))}
          maxLength={LIMITES.texto}
          erro={erros.profissao}
        />
      );
    case 'celular':
      return (
        <CampoTexto
          rotulo="Celular (WhatsApp)"
          type="tel"
          inputMode="tel"
          value={c.celular}
          onChange={filtrado(mascararTelefone)}
          maxLength={LIMITES.telefone}
          erro={erros.celular}
          placeholder="(11) 98888-7777"
        />
      );
    case 'email':
      return (
        <CampoTexto
          rotulo="E-mail"
          type="email"
          value={c.email}
          onChange={filtrado(filtrarEmail)}
          maxLength={LIMITES.email}
          erro={erros.email}
        />
      );
    case 'contato_nome':
      return (
        <CampoTexto
          rotulo="Contato de emergência"
          value={c.contato_nome}
          onChange={filtrado((t) => filtrarNome(t))}
          maxLength={LIMITES.nome}
          erro={erros.contato_nome}
          placeholder="Nome"
        />
      );
    case 'contato_telefone':
      return (
        <CampoTexto
          rotulo="Telefone do contato"
          type="tel"
          inputMode="tel"
          value={c.contato_telefone}
          onChange={filtrado(mascararTelefone)}
          maxLength={LIMITES.telefone}
          erro={erros.contato_telefone}
          placeholder="(11) 98888-7777"
        />
      );
    case 'valor':
      return (
        <CampoTexto
          rotulo="Valor da sessão"
          inputMode="decimal"
          value={c.valor}
          onChange={mudar}
          erro={erros.valor_sessao_centavos}
          placeholder="150,00"
          ajuda="Já vem preenchido em cada sessão nova."
        />
      );
    case 'pagador_nome':
      return (
        <CampoTexto
          rotulo="Nome de quem paga"
          value={c.pagador_nome}
          onChange={filtrado((t) => filtrarNome(t))}
          maxLength={LIMITES.nome}
          erro={erros.pagador_nome}
          placeholder="Só se não for o paciente"
          ajuda="Preencha só quando outra pessoa paga as sessões (o responsável de uma criança, por exemplo). Ela sai como pagadora no recibo do Receita Saúde; o paciente continua como quem recebeu o atendimento. O campo do CPF aparece depois do nome."
        />
      );
    case 'pagador_cpf':
      return (
        <CampoTexto
          rotulo="CPF de quem paga"
          inputMode="numeric"
          autoComplete="off"
          value={c.pagador_cpf}
          onChange={(e) => mudar({ target: { value: mascararCpf(e.target.value) } })}
          erro={erros.pagador_cpf}
          placeholder="000.000.000-00"
        />
      );
    case 'tipo':
      return <CampoTipo c={c} setC={setC} erros={erros} />;
    case 'convenio_id':
      return <CampoConvenio c={c} setC={setC} erros={erros} />;
    case 'status':
      return (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Situação</span>
          <Segmentado<StatusPaciente>
            rotulo="Situação"
            valor={c.status}
            aoMudar={(status) => setC((atual) => ({ ...atual, status }))}
            opcoes={[
              { valor: 'ativo', rotulo: 'Ativo' },
              { valor: 'inativo', rotulo: 'Inativo' },
              { valor: 'alta', rotulo: 'Alta' },
            ]}
          />
        </div>
      );
  }
}

export function TelaNovoPaciente({
  espera,
  nome,
  email,
}: {
  /** Grupo F (06/11): a pessoa da lista de espera que vira paciente. */
  espera?: string | undefined;
  /** Grupo F (06/11): quem marcou pela página de agendamento. */
  nome?: string | undefined;
  email?: string | undefined;
} = {}) {
  const [inicial, setInicial] = useState<Partial<Campos> | null>(
    espera ? null : { nome: nome ?? '', email: email ?? '' },
  );
  useEffect(() => {
    if (!espera) return;
    void pedir('listarEspera', {}).then((l) => {
      const e = l.find((x) => x.id === espera);
      setInicial(
        e ? { nome: e.nome, celular: e.celular ?? '', email: e.email ?? '' } : { nome: '' },
      );
    });
  }, [espera]);
  return (
    <>
      <CabecalhoInterno
        voltar={
          espera
            ? { rotulo: 'Lista de espera', link: { to: '/pacientes/espera' } }
            : { rotulo: 'Pacientes', link: { to: '/pacientes' } }
        }
        titulo="Novo paciente"
      />
      {inicial ? (
        <FormPaciente
          inicial={inicial}
          aoCriar={
            espera
              ? (id) => pedir('resolverEspera', { id: espera, dia: hojeLocal(), pacienteId: id })
              : undefined
          }
        />
      ) : (
        <Carregando />
      )}
    </>
  );
}

export function TelaEditarPaciente({ id }: { id: string }) {
  const { ficha } = useFicha(id);
  if (ficha === undefined) return <Carregando />;
  if (ficha === null) return <NaoEncontrado />;
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: ficha.nome, link: { to: '/pacientes/$id', params: { id } } }}
        titulo="Editar cadastro"
      />
      <FormPaciente ficha={ficha} />
    </>
  );
}

/** Os quatro campos do cadastro rápido, obrigatórios para paciente novo. */
export const CAMPOS_ESSENCIAIS = [
  'nome',
  'cpf',
  'email',
  'celular',
] as const satisfies readonly (keyof Campos)[];

const essencial = (k: keyof Campos) => (CAMPOS_ESSENCIAIS as readonly string[]).includes(k);

/** Os blocos de "Mais dados": os do cadastro sem os campos essenciais (o bloco vazio some). */
const BLOCOS_MAIS = BLOCOS_CADASTRO.map((b) => ({
  ...b,
  campos: b.campos.filter((k) => !essencial(k)),
})).filter((b) => b.campos.length > 0);

/** O erro veio num campo de "Mais dados" (o valor da sessão chega como valor_sessao_centavos). */
const erroEmMaisDados = (erros: Record<string, string>) =>
  Object.keys(erros).some((k) => !essencial(k as keyof Campos));

function FormPaciente({
  ficha,
  inicial,
  aoCriar,
}: {
  ficha?: FichaPaciente;
  /** Grupo F (06/11): campos já preenchidos no cadastro novo. */
  inicial?: Partial<Campos> | undefined;
  aoCriar?: ((id: string) => Promise<unknown>) | undefined;
}) {
  const navegar = useNavigate();
  const sessao = useSessao();
  const [c, setC] = useState<Campos>(() => ({ ...camposDe(ficha), ...inicial }));
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);
  // Paciente novo: só o essencial à vista. Editando: tudo aberto, como antes.
  const [maisAberto, setMaisAberto] = useState(!!ficha);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const dados = dadosDe(c);
    const errosExtras = dados
      ? undefined
      : { valor_sessao_centavos: 'Valor inválido. Ex.: 150,00' };
    const paraGravar = dados ?? dadosDe({ ...c, valor: '' });
    if (!paraGravar) return;
    setGravando(true);
    try {
      let id = ficha?.id;
      if (id) await pedir('editarPaciente', { id, dados: paraGravar, errosExtras });
      else {
        id = await pedir('criarPaciente', { dados: paraGravar, errosExtras });
        await aoCriar?.(id);
      }
      await sessao.recarregar();
      await navegar({ to: '/pacientes/$id', params: { id } });
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') {
        setErros(erro.campos);
        // Um erro escondido em "Mais dados" não pode ficar sem ser visto.
        if (erroEmMaisDados(erro.campos)) setMaisAberto(true);
      } else throw erro;
    } finally {
      setGravando(false);
    }
  }

  const campo = (k: keyof Campos) => (
    <div key={k} className={k === 'nome' || k === 'status' ? 'sm:col-span-2' : ''}>
      <CampoCadastro k={k} c={c} setC={setC} erros={erros} ficha={ficha} />
    </div>
  );

  return (
    <form
      onSubmit={(e) => void salvar(e)}
      noValidate
      data-tutorial={ficha ? undefined : 'cadastro-paciente'}
      className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6"
    >
      <fieldset className="m-0 flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5">
        <legend className="sr-only">Essencial</legend>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="m-0 text-base font-semibold">Essencial</h2>
          <span className="text-xs text-texto-suave">Os quatro são obrigatórios</span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{CAMPOS_ESSENCIAIS.map(campo)}</div>
      </fieldset>

      <section className="flex flex-col gap-5 rounded-2xl border border-borda bg-superficie-elevada">
        <button
          type="button"
          aria-expanded={maisAberto}
          aria-controls="mais-dados"
          onClick={() => setMaisAberto((v) => !v)}
          className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left md:px-5"
        >
          <span className="flex flex-1 flex-col">
            <span className="text-base font-semibold">Mais dados</span>
            <span className="text-xs text-texto-suave">
              Nascimento, origem, trabalho, emergência, atendimento e quem paga. Pode preencher
              depois.
            </span>
          </span>
          <ChevronDown
            size={18}
            aria-hidden
            className={`shrink-0 text-texto-suave transition-transform ${maisAberto ? 'rotate-180' : ''}`}
          />
        </button>
        {maisAberto && (
          <div id="mais-dados" className="flex flex-col gap-5 px-4 pb-4 md:px-5 md:pb-5">
            {BLOCOS_MAIS.map((b) => (
              <fieldset key={b.id} className="m-0 flex flex-col gap-3 border-0 p-0">
                <legend className="mb-1 p-0 text-sm font-semibold text-texto-suave">
                  {b.titulo}
                </legend>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {b.campos.filter((k) => campoVisivel(k, c, sessao.atendimento.tipos)).map(campo)}
                </div>
              </fieldset>
            ))}
          </div>
        )}
      </section>

      {/* No celular o botão fica preso embaixo da tela, à vista enquanto se preenche. */}
      <div className="sticky bottom-3 z-10 rounded-2xl border border-borda bg-superficie-elevada/95 p-2 shadow-lg backdrop-blur md:static md:border-0 md:bg-transparent md:p-0 md:shadow-none md:backdrop-blur-none">
        <Botao type="submit" variante="primaria" disabled={gravando} className="w-full md:w-auto">
          {ficha ? 'Salvar alterações' : 'Cadastrar paciente'}
        </Botao>
      </div>
    </form>
  );
}
