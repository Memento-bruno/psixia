// Ficha do paciente: sessões, financeiro, dados do cadastro e o prontuário que veio do app antigo.
import {
  dataBr,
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
import { Botao, FaixaDeNumeros, Segmentado } from '@psieasy/ui';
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

type Aba = 'sessoes' | 'financeiro' | 'dados' | 'prontuario';

const NOME_STATUS = { ativo: 'Ativo', inativo: 'Inativo', alta: 'Alta' } as const;

export function TelaFicha({ id }: { id: string }) {
  const { ficha, recarregar } = useFicha(id);
  const [aba, setAba] = useState<Aba>('sessoes');
  if (ficha === undefined) return <Carregando />;
  if (ficha === null) return <NaoEncontrado />;

  const anos =
    ficha.nascimento && ficha.nascimento_confirmado ? idade(ficha.nascimento, hojeLocal()) : null;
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
        <div className="flex gap-2">
          <Link
            to="/pacientes/$id/sessoes/nova"
            params={{ id }}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-ui bg-primaria px-3.5 text-sm font-semibold text-sobre-primaria no-underline hover:bg-primaria-forte"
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
        </div>
        <Segmentado<Aba>
          rotulo="Parte da ficha"
          valor={aba}
          aoMudar={setAba}
          opcoes={[
            { valor: 'sessoes', rotulo: 'Sessões', contagem: ficha.sessoes.length },
            { valor: 'financeiro', rotulo: 'Financeiro' },
            { valor: 'dados', rotulo: 'Dados' },
            { valor: 'prontuario', rotulo: 'Prontuário' },
          ]}
        />
      </CabecalhoInterno>
      {aba === 'sessoes' && <AbaSessoes ficha={ficha} />}
      {aba === 'financeiro' && <AbaFinanceiro ficha={ficha} recarregar={recarregar} />}
      {aba === 'dados' && <AbaDados ficha={ficha} />}
      {aba === 'prontuario' && <AbaProntuario ficha={ficha} />}
    </>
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

function AbaProntuario({ ficha }: { ficha: FichaPaciente }) {
  if (ficha.prontuario.length === 0)
    return (
      <p className="px-4 py-8 text-center text-sm text-texto-suave">
        Sem anamnese nem histórico. Os formulários chegam numa próxima etapa.
      </p>
    );
  const grupos = new Map<string, typeof ficha.prontuario>();
  for (const item of ficha.prontuario) {
    const chave = item.secao ? `${item.modelo} · ${item.secao}` : item.modelo;
    grupos.set(chave, [...(grupos.get(chave) ?? []), item]);
  }
  return (
    <div className="flex flex-col gap-4 px-4 py-4">
      <p className="m-0 text-xs text-texto-suave">
        Veio do PsiEasy antigo. Por enquanto só para leitura.
      </p>
      {[...grupos].map(([titulo, itens]) => (
        <section key={titulo} className="flex flex-col gap-1">
          <h2 className="m-0 text-sm font-semibold">{titulo}</h2>
          <dl className="m-0">
            {itens.map((i) => (
              <div
                key={`${i.rotulo}-${i.preenchidoEm}`}
                className="border-b border-borda-suave py-2"
              >
                <dt className="text-xs text-texto-suave">{i.rotulo}</dt>
                <dd className="m-0 text-sm whitespace-pre-wrap">{i.valor}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
