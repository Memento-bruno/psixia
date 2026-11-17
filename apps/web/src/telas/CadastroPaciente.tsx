// A aba Cadastro da ficha (redesenho de 25/10): os dados em blocos, na ordem em que se conhece a
// pessoa, e cada bloco se edita ali mesmo, sem ir para outra tela. Embaixo, as ações sobre o
// paciente (alta, inativo, planilha, lixeira).
import { dataBr, formatarCpf, formatarReais, hojeLocal, idade } from '@psixia/core';
import { Botao, estiloBotao } from '@psixia/ui';
import { useNavigate } from '@tanstack/react-router';
import {
  BriefcaseBusiness,
  Download,
  type LucideIcon,
  MapPin,
  PenLine,
  Phone,
  Siren,
  Stethoscope,
  Trash2,
  UserRound,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { confirmarApagar } from '../app/guarda';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { StatusPaciente } from '../banco/consultas';
import { type Atendimento, TIPO_PADRAO } from '../banco/convenios';
import type { FichaPaciente } from '../banco/pacientes';
import { ContaNaAgenda } from './ContaAgendaPaciente';
import {
  BLOCOS_CADASTRO,
  CampoCadastro,
  type Campos,
  camposDe,
  campoVisivel,
  dadosDe,
} from './FormPaciente';
import { usePlanilha } from './Planilhas';

type Bloco = (typeof BLOCOS_CADASTRO)[number];

const ICONE: Record<Bloco['id'], LucideIcon> = {
  identificacao: UserRound,
  origem: MapPin,
  formacao: BriefcaseBusiness,
  contato: Phone,
  emergencia: Siren,
  atendimento: Stethoscope,
  pagador: Wallet,
};

const NOME_STATUS: Record<StatusPaciente, string> = {
  ativo: 'Ativo',
  inativo: 'Inativo',
  alta: 'Alta',
};

/** O que aparece na leitura de cada bloco: rótulo e valor (ou `null`, "Não informado"). */
function linhas(b: Bloco, f: FichaPaciente, a: Atendimento): [string, string | null][] {
  const hoje = hojeLocal();
  switch (b.id) {
    case 'identificacao': {
      const anos = f.nascimento && f.nascimento_confirmado ? idade(f.nascimento, hoje) : null;
      return [
        ['Nome', f.nome],
        [
          'Nascimento',
          f.nascimento
            ? f.nascimento_confirmado
              ? `${dataBr(f.nascimento)}${anos !== null ? ` (${anos} anos)` : ''}`
              : `${dataBr(f.nascimento)} (padrão do app antigo, confira)`
            : null,
        ],
        ['Sexo', f.sexo],
        ['CPF', f.cpf ? formatarCpf(f.cpf) : null],
      ];
    }
    case 'origem':
      return [
        ['Nacionalidade', f.nacionalidade],
        ['Naturalidade', f.naturalidade],
      ];
    case 'formacao':
      return [
        ['Escolaridade', f.escolaridade],
        ['Formação', f.formacao],
        ['Profissão', f.profissao],
      ];
    case 'contato':
      return [
        ['Celular', f.celular],
        ['E-mail', f.email],
      ];
    case 'emergencia':
      return [
        ['Nome', f.contato_nome],
        ['Telefone', f.contato_telefone],
      ];
    case 'atendimento':
      return [
        ['Cadastrado em', f.cadastrado_em ? dataBr(f.cadastrado_em) : null],
        ['Código', f.codigo],
        ['Situação', NOME_STATUS[f.status]],
        ['Tipo de paciente', nomeDoTipo(f, a)],
        [
          'Valor da sessão',
          f.valor_sessao_centavos !== null ? formatarReais(f.valor_sessao_centavos) : null,
        ],
      ];
    case 'pagador':
      return [
        ['Nome', f.pagador_nome ?? null],
        ['CPF', f.pagador_cpf ? formatarCpf(f.pagador_cpf) : null],
      ];
  }
}

/** O erro vem com o nome do dado gravado; o campo "valor" da tela grava `valor_sessao_centavos`. */
const campoDoErro = (k: string) => (k === 'valor_sessao_centavos' ? 'valor' : k);

/**
 * Os erros de campos que não estão abertos na tela, num texto só, com o bloco de cada um (o CPF
 * errado de um cadastro antigo travava o Salvar de outro bloco sem dizer nada).
 */
function errosDeFora(erros: Record<string, string>, abertos: readonly string[]): string | null {
  const fora = Object.entries(erros)
    .filter(([k]) => !abertos.includes(campoDoErro(k)))
    .map(([k, msg]) => {
      const b = BLOCOS_CADASTRO.find((x) =>
        (x.campos as readonly string[]).includes(campoDoErro(k)),
      );
      return b ? `${msg} (em ${b.titulo})` : msg;
    });
  return fora.length ? `Não deu para salvar: ${fora.join(' ')}` : null;
}

/** "Plataforma · Zenklub", ou só o tipo quando não há convênio. */
function nomeDoTipo(f: FichaPaciente, a: Atendimento): string {
  const tipo = a.tipos.find((t) => t.id === (f.tipo ?? TIPO_PADRAO))?.nome ?? 'Particular';
  const conv = f.convenio_id ? a.convenios.find((c) => c.id === f.convenio_id) : undefined;
  return conv ? `${tipo} · ${conv.nome}` : tipo;
}

export function AbaCadastro({
  ficha,
  recarregar,
}: {
  ficha: FichaPaciente;
  recarregar: () => Promise<void>;
}) {
  const sessao = useSessao();
  const navegar = useNavigate();
  const planilha = usePlanilha();
  const [aberto, setAberto] = useState<Bloco['id']>();
  const [erroSituacao, setErroSituacao] = useState<string | null>(null);

  /** Grava o cadastro inteiro com as mudanças; devolve os erros por campo, se houver. */
  async function gravar(c: Campos): Promise<Record<string, string> | null> {
    const dados = dadosDe(c);
    if (!dados) return { valor_sessao_centavos: 'Valor inválido. Ex.: 150,00' };
    try {
      await pedir('editarPaciente', { id: ficha.id, dados });
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') return erro.campos;
      throw erro;
    }
    await Promise.all([recarregar(), sessao.recarregar()]);
    return null;
  }

  async function mudarSituacao(status: StatusPaciente) {
    const erros = await gravar({ ...camposDe(ficha), status });
    setErroSituacao(erros && errosDeFora(erros, []));
  }

  async function mandarParaLixeira() {
    const pergunta = `Mandar ${ficha.nome} para a lixeira? Nada é apagado de verdade.`;
    if (!(await confirmarApagar(pergunta, { pacienteId: ficha.id }))) return;
    await pedir('arquivarPaciente', { id: ficha.id });
    await sessao.recarregar();
    await navegar({ to: '/pacientes' });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm text-texto-suave">
        Na ordem em que a gente conhece a pessoa: quem é, de onde vem, o que faz, como falar com ela
        e, por fim, o atendimento.
      </p>
      {/* Em colunas, como num mural: o bloco curto não deixa vão embaixo (pedido do Bruno, 26/10). */}
      <div className="gap-4 md:columns-2 xl:columns-3 -mb-4 [&>section]:mb-4 [&>section]:break-inside-avoid">
        {BLOCOS_CADASTRO.map((b, i) => (
          <BlocoCadastro
            key={b.id}
            bloco={b}
            numero={i + 1}
            ficha={ficha}
            aberto={aberto === b.id}
            abrir={() => setAberto(b.id)}
            fechar={() => setAberto(undefined)}
            gravar={gravar}
          />
        ))}
      </div>
      <section
        aria-label="Ações"
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-borda bg-superficie-elevada px-4 py-3 md:px-5"
      >
        <h3 className="m-0 mr-1 text-base font-semibold">Ações</h3>
        <span className="flex-1 basis-56 text-sm text-texto-suave">
          Mudar a situação muda onde ele aparece nas listas e no Painel.
        </span>
        {planilha.aviso}
        {erroSituacao && (
          <p
            role="alert"
            className="m-0 basis-full rounded-ui bg-perigo-fundo px-3 py-2 text-sm text-perigo"
          >
            {erroSituacao}
          </p>
        )}
        {ficha.status !== 'alta' && (
          <Botao onClick={() => void mudarSituacao('alta')}>Dar alta</Botao>
        )}
        {ficha.status !== 'inativo' && (
          <Botao onClick={() => void mudarSituacao('inativo')}>Marcar inativo</Botao>
        )}
        {ficha.status !== 'ativo' && (
          <Botao onClick={() => void mudarSituacao('ativo')}>Voltar a ativo</Botao>
        )}
        <Botao onClick={() => planilha.baixar('sessoes', { pacienteId: ficha.id })}>
          <Download size={16} aria-hidden />
          Sessões em planilha
        </Botao>
        <Botao variante="perigo" onClick={() => void mandarParaLixeira()}>
          <Trash2 size={16} aria-hidden />
          Mandar para a lixeira
        </Botao>
      </section>
      <ContaNaAgenda pacienteId={ficha.id} />
    </div>
  );
}

function BlocoCadastro({
  bloco,
  numero,
  ficha,
  aberto,
  abrir,
  fechar,
  gravar,
}: {
  bloco: Bloco;
  numero: number;
  ficha: FichaPaciente;
  aberto: boolean;
  abrir: () => void;
  fechar: () => void;
  gravar: (c: Campos) => Promise<Record<string, string> | null>;
}) {
  const { atendimento } = useSessao();
  const [c, setC] = useState<Campos>(() => camposDe(ficha));
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);
  const Icone = ICONE[bloco.id];
  const visiveis = bloco.campos.filter((k) => campoVisivel(k, c, atendimento.tipos));
  const deFora = errosDeFora(erros, visiveis);

  function editar() {
    setC(camposDe(ficha));
    setErros({});
    abrir();
  }

  async function salvar() {
    setGravando(true);
    try {
      // Só os campos deste bloco mudam; o resto vai como está gravado.
      const base = camposDe(ficha);
      const novo = { ...base };
      for (const k of bloco.campos) Object.assign(novo, { [k]: c[k] });
      const e = await gravar(novo);
      if (e) setErros(e);
      else fechar();
    } finally {
      setGravando(false);
    }
  }

  return (
    <section
      aria-label={bloco.titulo}
      className={`flex flex-col gap-3 rounded-2xl bg-superficie-elevada p-4 md:p-5 ${aberto ? 'border-2 border-primaria' : 'border border-borda'}`}
    >
      <header className="flex items-center gap-2">
        <span
          aria-hidden
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-info-fundo text-xs font-bold text-primaria"
        >
          {numero}
        </span>
        <h3 className="m-0 flex flex-1 items-center gap-1.5 text-base font-semibold">
          <Icone size={16} aria-hidden className="text-texto-suave" />
          {bloco.titulo}
        </h3>
        {!aberto && (
          <button
            type="button"
            onClick={editar}
            aria-label={`Editar ${bloco.titulo}`}
            className={estiloBotao({ variante: 'link', tamanho: 'pequeno' })}
          >
            <PenLine size={14} aria-hidden />
            Editar
          </button>
        )}
      </header>
      {aberto ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
          className="flex flex-col gap-3"
        >
          {visiveis.map((k) => (
            <CampoCadastro key={k} k={k} c={c} setC={setC} erros={erros} ficha={ficha} />
          ))}
          {deFora && (
            <p
              role="alert"
              className="m-0 rounded-ui bg-perigo-fundo px-3 py-2 text-sm text-perigo"
            >
              {deFora}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Botao type="button" onClick={fechar} disabled={gravando}>
              Cancelar
            </Botao>
            <Botao type="submit" variante="primaria" disabled={gravando}>
              {gravando ? 'Salvando…' : 'Salvar'}
            </Botao>
          </div>
        </form>
      ) : (
        <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
          {linhas(bloco, ficha, atendimento).map(([rotulo, valor]) => (
            <div
              key={rotulo}
              className={`min-w-0 ${rotulo === 'Nome' || rotulo === 'E-mail' ? 'col-span-2' : ''}`}
            >
              <dt className="text-xs text-texto-suave">{rotulo}</dt>
              <dd className="m-0 mt-0.5 text-sm break-words">
                {valor ?? <span className="text-texto-fraco">Não informado</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
