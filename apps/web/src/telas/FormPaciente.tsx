// Cadastro e edição do paciente. Só o nome é obrigatório; o resto pode vir depois.
import { formatarCpf, lerReais, mascararCpf } from '@psieasy/core';
import { Botao, CampoEscolha, CampoTexto, Segmentado } from '@psieasy/ui';
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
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
] as const satisfies readonly { id: string; titulo: string; campos: readonly (keyof Campos)[] }[];

/** O convênio só aparece quando o tipo escolhido tem cadastro (Convênio, Plataforma). */
export function campoVisivel(k: keyof Campos, c: Campos, tipos: readonly TipoPaciente[]) {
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
  switch (k) {
    case 'nome':
      return (
        <CampoTexto
          rotulo="Nome completo"
          value={c.nome}
          onChange={mudar}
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
        />
      );
    case 'nacionalidade':
      return <CampoTexto rotulo="Nacionalidade" value={c.nacionalidade} onChange={mudar} />;
    case 'naturalidade':
      return <CampoTexto rotulo="Naturalidade" value={c.naturalidade} onChange={mudar} />;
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
      return <CampoTexto rotulo="Formação" value={c.formacao} onChange={mudar} />;
    case 'profissao':
      return <CampoTexto rotulo="Profissão" value={c.profissao} onChange={mudar} />;
    case 'celular':
      return (
        <CampoTexto
          rotulo="Celular (WhatsApp)"
          type="tel"
          inputMode="tel"
          value={c.celular}
          onChange={mudar}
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
          onChange={mudar}
          erro={erros.email}
        />
      );
    case 'contato_nome':
      return (
        <CampoTexto
          rotulo="Contato de emergência"
          value={c.contato_nome}
          onChange={mudar}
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
          onChange={mudar}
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

export function TelaNovoPaciente() {
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Pacientes', link: { to: '/pacientes' } }}
        titulo="Novo paciente"
      />
      <FormPaciente />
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

function FormPaciente({ ficha }: { ficha?: FichaPaciente }) {
  const navegar = useNavigate();
  const sessao = useSessao();
  const [c, setC] = useState<Campos>(() => camposDe(ficha));
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const dados = dadosDe(c);
    if (!dados) {
      setErros({ valor_sessao_centavos: 'Valor inválido. Ex.: 150,00' });
      return;
    }
    setGravando(true);
    try {
      let id = ficha?.id;
      if (id) await pedir('editarPaciente', { id, dados });
      else id = await pedir('criarPaciente', { dados });
      await sessao.recarregar();
      await navegar({ to: '/pacientes/$id', params: { id } });
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') setErros(erro.campos);
      else throw erro;
    } finally {
      setGravando(false);
    }
  }

  return (
    <form onSubmit={(e) => void salvar(e)} noValidate className="flex flex-col gap-5 px-4 py-4">
      {BLOCOS_CADASTRO.map((b) => (
        <fieldset key={b.id} className="m-0 flex flex-col gap-3 border-0 p-0">
          <legend className="mb-1 p-0 text-sm font-semibold text-texto-suave">{b.titulo}</legend>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {b.campos
              .filter((k) => campoVisivel(k, c, sessao.atendimento.tipos))
              .map((k) => (
                <div key={k} className={k === 'nome' || k === 'status' ? 'sm:col-span-2' : ''}>
                  <CampoCadastro k={k} c={c} setC={setC} erros={erros} ficha={ficha} />
                </div>
              ))}
          </div>
        </fieldset>
      ))}
      <Botao type="submit" variante="primaria" disabled={gravando} className="mt-2">
        {ficha ? 'Salvar alterações' : 'Cadastrar paciente'}
      </Botao>
    </form>
  );
}
