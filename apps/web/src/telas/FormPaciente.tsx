// Cadastro e edição do paciente. Só o nome é obrigatório; o resto pode vir depois.
import { formatarCpf, lerReais } from '@psieasy/core';
import { Botao, CampoEscolha, CampoTexto, Segmentado } from '@psieasy/ui';
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { useFicha } from '../app/ficha';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { StatusPaciente } from '../banco/consultas';
import type { DadosPaciente, FichaPaciente } from '../banco/pacientes';
import { CabecalhoInterno, Carregando, NaoEncontrado } from './comum';

const SEXOS = ['Feminino', 'Masculino', 'Não-binário', 'Outro', 'Prefere não dizer'];
// As mesmas do app antigo.
const ESCOLARIDADES = [
  'Fundamental',
  'Médio',
  'Superior',
  'Pós-graduação',
  'Mestrado',
  'Doutorado',
];

/** Tudo como texto, do jeito que está nos campos. */
type Campos = Record<Exclude<keyof DadosPaciente, 'status' | 'valor_sessao_centavos'>, string> & {
  valor: string;
  status: StatusPaciente;
};

const reais = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));

function camposDe(f?: FichaPaciente): Campos {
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
  };
}

const opcoes = (lista: string[], atual: string) => [
  { valor: '', rotulo: 'Não informado' },
  ...[...lista, ...(atual && !lista.includes(atual) ? [atual] : [])].map((v) => ({
    valor: v,
    rotulo: v,
  })),
];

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
  const mudar = (k: keyof Campos) => (e: { target: { value: string } }) =>
    setC((atual) => ({ ...atual, [k]: e.target.value }));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const valor = c.valor.trim() ? lerReais(c.valor) : null;
    if (c.valor.trim() && valor === null) {
      setErros({ valor_sessao_centavos: 'Valor inválido. Ex.: 150,00' });
      return;
    }
    const { valor: _, ...resto } = c;
    const dados: DadosPaciente = {
      ...resto,
      nascimento: c.nascimento || null,
      valor_sessao_centavos: valor,
    };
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
    <form onSubmit={(e) => void salvar(e)} noValidate className="flex flex-col gap-4 px-4 py-4">
      <CampoTexto
        rotulo="Nome completo"
        value={c.nome}
        onChange={mudar('nome')}
        erro={erros.nome}
        autoComplete="off"
        required
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <CampoTexto
          rotulo="Celular (WhatsApp)"
          type="tel"
          inputMode="tel"
          value={c.celular}
          onChange={mudar('celular')}
          erro={erros.celular}
          placeholder="(11) 98888-7777"
        />
        <CampoTexto
          rotulo="Nascimento"
          type="date"
          value={c.nascimento}
          onChange={mudar('nascimento')}
          erro={erros.nascimento}
          {...(ficha?.nascimento && !ficha.nascimento_confirmado
            ? { ajuda: 'O app antigo guardava 01/01/2000 quando ficava em branco.' }
            : {})}
        />
        <CampoTexto
          rotulo="CPF"
          inputMode="numeric"
          value={c.cpf}
          onChange={mudar('cpf')}
          erro={erros.cpf}
          placeholder="000.000.000-00"
        />
        <CampoTexto
          rotulo="E-mail"
          type="email"
          value={c.email}
          onChange={mudar('email')}
          erro={erros.email}
        />
        <CampoTexto
          rotulo="Valor da sessão"
          inputMode="decimal"
          value={c.valor}
          onChange={mudar('valor')}
          erro={erros.valor_sessao_centavos}
          placeholder="150,00"
          ajuda="Já vem preenchido em cada sessão nova."
        />
        <CampoEscolha
          rotulo="Sexo"
          value={c.sexo}
          onChange={mudar('sexo')}
          opcoes={opcoes(SEXOS, c.sexo)}
        />
        <CampoEscolha
          rotulo="Escolaridade"
          value={c.escolaridade}
          onChange={mudar('escolaridade')}
          opcoes={opcoes(ESCOLARIDADES, c.escolaridade)}
        />
        <CampoTexto rotulo="Profissão" value={c.profissao} onChange={mudar('profissao')} />
        <CampoTexto rotulo="Formação" value={c.formacao} onChange={mudar('formacao')} />
        <CampoTexto
          rotulo="Nacionalidade"
          value={c.nacionalidade}
          onChange={mudar('nacionalidade')}
        />
        <CampoTexto rotulo="Naturalidade" value={c.naturalidade} onChange={mudar('naturalidade')} />
        <CampoTexto
          rotulo="Contato de emergência"
          value={c.contato_nome}
          onChange={mudar('contato_nome')}
          placeholder="Nome"
        />
        <CampoTexto
          rotulo="Telefone do contato"
          type="tel"
          inputMode="tel"
          value={c.contato_telefone}
          onChange={mudar('contato_telefone')}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium" id="rotulo-situacao">
          Situação
        </span>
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
      <Botao type="submit" variante="primaria" disabled={gravando} className="mt-2">
        {ficha ? 'Salvar alterações' : 'Cadastrar paciente'}
      </Botao>
    </form>
  );
}
