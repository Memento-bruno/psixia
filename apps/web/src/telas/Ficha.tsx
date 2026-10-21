// Ficha do paciente: resumo no topo, sessões, financeiro, anamnese, histórico e dados do cadastro.
import {
  dataBr,
  fazAniversario,
  formatarCpf,
  formatarReais,
  hojeLocal,
  idade,
  linkWhatsApp,
  mensagemCobranca,
  resumoFinanceiro,
  sessoesACobrar,
  situacaoFinanceira,
} from '@psieasy/core';
import { Botao, Etiqueta, FaixaDeNumeros, Segmentado } from '@psieasy/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useFicha } from '../app/ficha';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import {
  CabecalhoInterno,
  Carregando,
  dataComDia,
  EtiquetaSituacao,
  NaoEncontrado,
  NOME_PRESENCA,
} from './comum';
import { FormularioClinico } from './Prontuario';

type Aba = 'sessoes' | 'financeiro' | 'anamnese' | 'historico' | 'dados';

const NOME_STATUS = { ativo: 'Ativo', inativo: 'Inativo', alta: 'Alta' } as const;

export function TelaFicha({ id }: { id: string }) {
  const { ficha, recarregar } = useFicha(id);
  const [aba, setAba] = useState<Aba>('sessoes');
  if (ficha === undefined) return <Carregando />;
  if (ficha === null) return <NaoEncontrado />;

  const anos =
    ficha.nascimento && ficha.nascimento_confirmado ? idade(ficha.nascimento, hojeLocal()) : null;
  const cobranca = mensagemCobranca(ficha.nome, ficha.sessoes);
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Pacientes', link: { to: '/pacientes' } }}
        titulo={ficha.nome}
        subtitulo={[ficha.codigo, NOME_STATUS[ficha.status], anos !== null ? `${anos} anos` : null]
          .filter(Boolean)
          .join(' · ')}
        acao={
          <Link
            to="/pacientes/$id/editar"
            params={{ id }}
            aria-label="Editar cadastro"
            className="inline-flex size-10 items-center justify-center rounded-ui bg-superficie text-texto hover:bg-borda"
          >
            <Pencil size={16} aria-hidden />
          </Link>
        }
      >
        <ResumoFicha ficha={ficha} />
        <div className="flex flex-wrap gap-2">
          <Link
            to="/pacientes/$id/sessoes/nova"
            params={{ id }}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-ui bg-primaria px-3.5 text-sm font-semibold text-sobre-primaria no-underline hover:bg-primaria-forte sm:flex-none"
          >
            <Plus size={16} strokeWidth={2.4} aria-hidden />
            Nova sessão
          </Link>
          {ficha.celular_e164 && (
            <a
              href={linkWhatsApp(ficha.celular_e164)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-ui bg-superficie px-3.5 text-sm font-medium text-texto no-underline hover:bg-borda"
            >
              <MessageCircle size={16} aria-hidden />
              WhatsApp
            </a>
          )}
          {ficha.celular_e164 && cobranca && (
            <a
              href={linkWhatsApp(ficha.celular_e164, cobranca)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-ui bg-perigo-fundo px-3.5 text-sm font-medium text-perigo no-underline"
            >
              <MessageCircle size={16} aria-hidden />
              Cobrar
            </a>
          )}
        </div>
        <Segmentado<Aba>
          rotulo="Parte da ficha"
          valor={aba}
          aoMudar={setAba}
          opcoes={[
            { valor: 'sessoes', rotulo: 'Sessões', contagem: ficha.sessoes.length },
            { valor: 'financeiro', rotulo: 'Financeiro' },
            { valor: 'anamnese', rotulo: 'Anamnese' },
            { valor: 'historico', rotulo: 'Histórico' },
            { valor: 'dados', rotulo: 'Dados' },
          ]}
        />
      </CabecalhoInterno>
      {aba === 'sessoes' && <AbaSessoes ficha={ficha} />}
      {aba === 'financeiro' && <AbaFinanceiro ficha={ficha} recarregar={recarregar} />}
      {aba === 'anamnese' && (
        <FormularioClinico pacienteId={id} tipo="anamnese" aoSalvar={() => void recarregar()} />
      )}
      {aba === 'historico' && <FormularioClinico pacienteId={id} tipo="historico" />}
      {aba === 'dados' && <AbaDados ficha={ficha} />}
    </>
  );
}

/**
 * O topo da ficha, como no app antigo: situação, alertas, dados de contato e datas, e o registro da
 * última sessão (ou o plano terapêutico), para relembrar o caso antes de atender.
 */
function ResumoFicha({ ficha }: { ficha: FichaPaciente }) {
  const { pacientes } = useSessao();
  const [mostrarPlano, setMostrarPlano] = useState(false);
  const daLista = pacientes.find((p) => p.id === ficha.id);
  const hoje = hojeLocal();
  const comData = ficha.sessoes.filter((s) => s.data !== null && s.data <= hoje);
  const ultima = comData[0];
  const primeira = comData.at(-1);
  const ultimoRegistro = ficha.sessoes.find((s) => s.evolucao?.trim());
  const aReceber = resumoFinanceiro(ficha.sessoes).aReceberCentavos;
  const aniversario =
    ficha.nascimento_confirmado && ficha.nascimento && fazAniversario(ficha.nascimento, hoje);

  const dados: [string, string | null][] = [
    ['Celular', ficha.celular],
    ['Profissão', ficha.profissao],
    [
      'Valor da sessão',
      ficha.valor_sessao_centavos === null ? null : formatarReais(ficha.valor_sessao_centavos),
    ],
    ['Primeira sessão', primeira?.data ? dataBr(primeira.data) : null],
    ['Última sessão', ultima?.data ? dataBr(ultima.data) : null],
    ['Cadastro', ficha.cadastrado_em ? dataBr(ficha.cadastrado_em) : null],
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {aReceber > 0 ? (
          <Etiqueta tom="perigo" titulo="Tem sessão a receber">
            Inadimplente · {formatarReais(aReceber)}
          </Etiqueta>
        ) : (
          <Etiqueta tom="sucesso">Em dia</Etiqueta>
        )}
        {aniversario && (
          <Etiqueta tom="aviso" titulo="Faz aniversário hoje">
            🎂 Aniversário
          </Etiqueta>
        )}
        {daLista?.alertas.medicacao && <Etiqueta tom="info">💊 Toma medicação</Etiqueta>}
        {daLista?.alertas.deficiencia && <Etiqueta tom="info">♿ Pessoa com deficiência</Etiqueta>}
        {daLista?.alertas.doencaCronica && <Etiqueta tom="info">❤️‍🩹 Doença crônica</Etiqueta>}
      </div>
      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 xl:grid-cols-6">
        {dados.map(([rotulo, valor]) => (
          <div key={rotulo} className="min-w-0">
            <dt className="text-[11px] text-texto-suave">{rotulo}</dt>
            <dd className="m-0 truncate text-sm tabular-nums">
              {valor ?? <span className="text-texto-fraco">–</span>}
            </dd>
          </div>
        ))}
      </dl>
      {(ultimoRegistro || ficha.planoTerapeutico) && (
        <section
          aria-label={mostrarPlano ? 'Plano terapêutico' : 'Registro da última sessão'}
          className="rounded-ui border border-borda bg-superficie p-3"
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 className="m-0 text-xs font-semibold text-texto-suave">
              {mostrarPlano
                ? 'Plano terapêutico'
                : `Registro da última sessão${ultimoRegistro?.data ? ` · ${dataBr(ultimoRegistro.data)}` : ''}`}
            </h2>
            <button
              type="button"
              onClick={() => setMostrarPlano((v) => !v)}
              className="text-xs font-medium text-primaria"
            >
              {mostrarPlano ? 'Ver última sessão' : 'Ver plano terapêutico'}
            </button>
          </div>
          <p className="m-0 line-clamp-6 text-sm whitespace-pre-wrap">
            {mostrarPlano
              ? (ficha.planoTerapeutico ??
                'Nenhum plano terapêutico registrado. Escreva na Anamnese.')
              : (ultimoRegistro?.evolucao ?? 'Nenhuma sessão com evolução escrita.')}
          </p>
        </section>
      )}
    </div>
  );
}

function AbaSessoes({ ficha }: { ficha: FichaPaciente }) {
  if (ficha.sessoes.length === 0)
    return (
      <p className="px-4 py-8 text-center text-sm text-texto-suave">Nenhuma sessão registrada.</p>
    );
  return (
    <ul className="m-0 list-none p-0" aria-label="Sessões">
      {ficha.sessoes.map((s) => (
        <li key={s.id} className="border-b border-borda-suave">
          <Link
            to="/pacientes/$id/sessoes/$sessao"
            params={{ id: ficha.id, sessao: s.id }}
            className="flex min-h-11 items-center gap-2.5 px-4 py-2.5 text-texto no-underline hover:bg-superficie"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-px">
              <span className="text-[15px] font-semibold tabular-nums">
                {s.data ? dataComDia(s.data) : 'Sem data'}
                {s.hora_inicio && <span className="font-normal"> · {s.hora_inicio}</span>}
              </span>
              <span className="truncate text-xs text-texto-suave">
                {s.presenca ? NOME_PRESENCA[s.presenca] : 'Presença não marcada'}
                {s.evolucao && ` · ${s.evolucao}`}
              </span>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              {s.valor_centavos !== null && (
                <span className="text-xs tabular-nums">{formatarReais(s.valor_centavos)}</span>
              )}
              <EtiquetaSituacao situacao={situacaoFinanceira(s)} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function AbaFinanceiro({
  ficha,
  recarregar,
}: {
  ficha: FichaPaciente;
  recarregar: () => Promise<void>;
}) {
  const sessao = useSessao();
  const resumo = resumoFinanceiro(ficha.sessoes);
  const pendentes = sessoesACobrar(ficha.sessoes);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [gravando, setGravando] = useState(false);
  const mensagem = mensagemCobranca(ficha.nome, ficha.sessoes);
  const totalMarcado = pendentes
    .filter((s) => marcadas.has(s.id))
    .reduce((t, s) => t + (s.valor_centavos ?? 0), 0);

  const alternar = (id: string) =>
    setMarcadas((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function pagar() {
    setGravando(true);
    try {
      await pedir('marcarPagas', { ids: [...marcadas], paga: true });
      setMarcadas(new Set());
      await Promise.all([recarregar(), sessao.recarregar()]);
    } finally {
      setGravando(false);
    }
  }

  return (
    <>
      <FaixaDeNumeros
        itens={[
          { rotulo: 'Recebido', valor: formatarReais(resumo.recebidoCentavos) },
          {
            rotulo: 'A receber',
            valor: formatarReais(resumo.aReceberCentavos),
            tom: resumo.aReceberCentavos ? 'perigo' : 'normal',
          },
          {
            rotulo: 'Presença',
            valor: resumo.presenca === null ? '–' : `${Math.round(resumo.presenca * 100)}%`,
          },
        ]}
      />
      {pendentes.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-texto-suave">Nada a receber.</p>
      ) : (
        <>
          <ul className="m-0 list-none p-0" aria-label="Sessões a receber">
            {pendentes.map((s) => (
              <li key={s.id} className="border-b border-borda-suave">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2.5">
                  <input
                    type="checkbox"
                    className="size-5 accent-primaria"
                    checked={marcadas.has(s.id)}
                    onChange={() => alternar(s.id)}
                  />
                  <span className="flex-1 text-[15px] tabular-nums">
                    {s.data ? dataComDia(s.data) : 'Sem data'}
                    {s.presenca === 'falta' && (
                      <span className="text-xs text-texto-suave"> · faltou</span>
                    )}
                  </span>
                  <span className="text-sm font-semibold tabular-nums">
                    {formatarReais(s.valor_centavos ?? 0)}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 px-4 py-4">
            <Botao
              variante="primaria"
              disabled={marcadas.size === 0 || gravando}
              onClick={() => void pagar()}
            >
              {marcadas.size === 0
                ? 'Marque as sessões pagas'
                : `Marcar ${marcadas.size} como ${marcadas.size === 1 ? 'paga' : 'pagas'} · ${formatarReais(totalMarcado)}`}
            </Botao>
            {ficha.celular_e164 && mensagem && (
              <a
                href={linkWhatsApp(ficha.celular_e164, mensagem)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-ui bg-superficie px-3.5 text-sm font-medium text-texto no-underline hover:bg-borda"
              >
                <MessageCircle size={16} aria-hidden />
                Cobrar no WhatsApp
              </a>
            )}
          </div>
          {!ficha.celular_e164 && (
            <p className="m-0 px-4 pb-4 text-xs text-texto-suave">
              Cadastre o celular para mandar a cobrança pelo WhatsApp.
            </p>
          )}
        </>
      )}
    </>
  );
}

function AbaDados({ ficha }: { ficha: FichaPaciente }) {
  const navegar = useNavigate();
  const sessao = useSessao();
  const linhas: [string, string | null][] = [
    [
      'Nascimento',
      ficha.nascimento
        ? `${dataBr(ficha.nascimento)}${ficha.nascimento_confirmado ? '' : ' (padrão do app antigo, confira)'}`
        : null,
    ],
    ['CPF', ficha.cpf ? formatarCpf(ficha.cpf) : null],
    ['Celular', ficha.celular],
    ['E-mail', ficha.email],
    ['Sexo', ficha.sexo],
    ['Escolaridade', ficha.escolaridade],
    ['Formação', ficha.formacao],
    ['Profissão', ficha.profissao],
    ['Nacionalidade', ficha.nacionalidade],
    ['Naturalidade', ficha.naturalidade],
    [
      'Valor da sessão',
      ficha.valor_sessao_centavos !== null ? formatarReais(ficha.valor_sessao_centavos) : null,
    ],
    [
      'Contato de emergência',
      [ficha.contato_nome, ficha.contato_telefone].filter(Boolean).join(' · ') || null,
    ],
    ['Cadastrado em', ficha.cadastrado_em ? dataBr(ficha.cadastrado_em) : null],
  ];

  async function mandarParaLixeira() {
    if (!window.confirm(`Mandar ${ficha.nome} para a lixeira? Nada é apagado de verdade.`)) return;
    await pedir('arquivarPaciente', { id: ficha.id });
    await sessao.recarregar();
    await navegar({ to: '/pacientes' });
  }

  return (
    <>
      <dl className="m-0 px-4 py-2">
        {linhas.map(([rotulo, valor]) => (
          <div
            key={rotulo}
            className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 border-b border-borda-suave py-2.5"
          >
            <dt className="text-sm text-texto-suave">{rotulo}</dt>
            <dd className="m-0 text-sm break-words">
              {valor ?? <span className="text-texto-fraco">Não informado</span>}
            </dd>
          </div>
        ))}
      </dl>
      <div className="px-4 py-4">
        <Botao variante="perigo" onClick={() => void mandarParaLixeira()}>
          <Trash2 size={16} aria-hidden />
          Mandar para a lixeira
        </Botao>
      </div>
    </>
  );
}
