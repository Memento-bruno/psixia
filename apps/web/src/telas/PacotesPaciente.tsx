// Pacotes e mensalidades na ficha (aba Financeiro), grupo fiscal 06/11: a psicóloga cria um pacote
// de N sessões ou uma mensalidade, com o valor total e as parcelas; aqui aparece o saldo de sessões
// (usadas, marcadas e restantes), cada parcela com pago/não pago e o recibo de cada uma.
import {
  dataBr,
  dividirParcelas,
  formatarReais,
  hojeLocal,
  lerReais,
  saldoPacote,
  type TipoPacote,
} from '@psixia/core';
import { Botao, CampoTexto, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { Package, Plus, Receipt, Trash2 } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import { nomePacote, type Pacote, type Parcela } from '../banco/pacotes';
import { emitirReciboParcela, entregar, FaltaProfissional } from '../documentos/emitir';

const caixa = 'rounded-2xl border border-borda bg-superficie-elevada';

export function PacotesPaciente({
  ficha,
  recarregar,
}: {
  ficha: FichaPaciente;
  recarregar: () => Promise<void>;
}) {
  const app = useSessao();
  const [pacotes, setPacotes] = useState<Pacote[]>();
  const [novo, setNovo] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [documento, setDocumento] = useState<
    | { gerando: true }
    | { numero: string; arquivo: File }
    | { erro: string; semProfissional: boolean }
  >();
  const ler = useCallback(
    async () => setPacotes(await pedir('listarPacotes', { pacienteId: ficha.id })),
    [ficha.id],
  );
  // Relê quando as sessões da ficha mudam (uma sessão nova pode consumir o pacote).
  // biome-ignore lint/correctness/useExhaustiveDependencies: a ficha muda a cada gravação
  useEffect(() => {
    void ler();
  }, [ler, ficha]);

  async function gravar(acao: () => Promise<unknown>) {
    setGravando(true);
    try {
      await acao();
      await Promise.all([ler(), recarregar(), app.recarregar()]);
    } finally {
      setGravando(false);
    }
  }

  async function recibo(p: Pacote, x: Parcela) {
    setDocumento({ gerando: true });
    try {
      setDocumento(
        await emitirReciboParcela(ficha, x, { nome: nomePacote(p), de: p.parcelas.length }),
      );
    } catch (e) {
      setDocumento({ erro: (e as Error).message, semProfissional: e instanceof FaltaProfissional });
    }
  }

  if (!pacotes) return null;
  const hoje = hojeLocal();

  return (
    <section aria-labelledby="pacotes" className={`${caixa} flex flex-col gap-3 p-4 md:p-5`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="pacotes" className="m-0 text-base font-semibold">
          Pacotes e mensalidades
        </h3>
        <Info rotulo="Sobre pacotes">
          Um pacote de N sessões ou uma mensalidade, com o valor total pago em parcelas. As sessões
          a partir do início consomem o pacote sozinhas (falta justificada não consome). O dinheiro
          entra pelas parcelas, na data de vencimento: as sessões do pacote aparecem como "No
          pacote" e não somam de novo no Financeiro. Cada parcela paga tem o seu recibo.
        </Info>
        <span className="flex-1" />
        {!novo && (
          <Botao onClick={() => setNovo(true)}>
            <Plus size={16} aria-hidden />
            Novo pacote
          </Botao>
        )}
      </div>

      {novo && (
        <NovoPacote
          ficha={ficha}
          fechar={() => setNovo(false)}
          criado={() => gravar(async () => setNovo(false))}
        />
      )}

      {pacotes.length === 0 && !novo && (
        <p className="m-0 text-sm text-texto-suave">Nenhum pacote para este paciente.</p>
      )}

      {pacotes.map((p) => {
        const saldo = saldoPacote(p, p.sessoes, hoje);
        const pagas = p.parcelas.filter((x) => x.paga);
        const total = p.sessoes_total ?? 0;
        return (
          <article
            key={p.id}
            aria-label={nomePacote(p)}
            className="flex flex-col gap-3 rounded-2xl border border-borda-suave p-3"
          >
            <div className="flex flex-wrap items-start gap-2">
              <Package size={18} aria-hidden className="mt-0.5 shrink-0 text-primaria" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold">
                  {nomePacote(p)}
                  {p.encerrado_em && (
                    <span className="ml-2 text-xs font-normal text-texto-suave">encerrado</span>
                  )}
                </span>
                <span className="text-xs text-texto-suave tabular-nums">
                  {p.tipo === 'mensal' && p.fim
                    ? `De ${dataBr(p.inicio)} a ${dataBr(p.fim)}`
                    : `Desde ${dataBr(p.inicio)}`}{' '}
                  · {formatarReais(p.valor_total_centavos)} em {p.parcelas.length}{' '}
                  {p.parcelas.length === 1 ? 'parcela' : 'parcelas'} · {pagas.length} paga
                  {pagas.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="flex gap-1">
                <Botao
                  tamanho="pequeno"
                  variante="fantasma"
                  disabled={gravando}
                  onClick={() =>
                    void gravar(() =>
                      pedir('encerrarPacote', { id: p.id, encerrado: !p.encerrado_em }),
                    )
                  }
                >
                  {p.encerrado_em ? 'Reabrir' : 'Encerrar'}
                </Botao>
                <Botao
                  tamanho="pequeno"
                  variante="apagar"
                  icone
                  aria-label={`Apagar ${nomePacote(p)}`}
                  disabled={gravando}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Apagar o pacote? As sessões voltam a valer sozinhas e as parcelas saem das contas.',
                      )
                    )
                      void gravar(() => pedir('apagarPacote', { id: p.id }));
                  }}
                >
                  <Trash2 size={14} aria-hidden />
                </Botao>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <p className="m-0 text-sm tabular-nums" data-saldo="">
                <strong>{saldo.usadas}</strong> {saldo.usadas === 1 ? 'usada' : 'usadas'} ·{' '}
                <strong>{saldo.agendadas}</strong> {saldo.agendadas === 1 ? 'marcada' : 'marcadas'}
                {saldo.restantes !== null && (
                  <>
                    {' '}
                    · <strong>{saldo.restantes}</strong>{' '}
                    {saldo.restantes === 1 ? 'restante' : 'restantes'} de {total}
                  </>
                )}
              </p>
              {saldo.restantes !== null && total > 0 && (
                <div
                  className="flex h-2 overflow-hidden rounded-full bg-superficie"
                  role="img"
                  aria-label={`${saldo.usadas} de ${total} sessões usadas`}
                >
                  <span
                    className="bg-primaria"
                    style={{ width: `${(100 * saldo.usadas) / total}%` }}
                  />
                  <span
                    className="bg-primaria/35"
                    style={{ width: `${(100 * saldo.agendadas) / total}%` }}
                  />
                </div>
              )}
            </div>

            <ul aria-label={`Parcelas de ${nomePacote(p)}`} className="m-0 list-none p-0">
              {p.parcelas.map((x) => {
                const vencida = !x.paga && x.vencimento <= hoje;
                return (
                  <li
                    key={x.id}
                    className="flex flex-wrap items-center gap-2 border-t border-borda-suave py-1.5"
                  >
                    <span className="w-full min-w-0 text-sm tabular-nums sm:w-auto sm:flex-1">
                      {x.numero}/{p.parcelas.length} · vence{' '}
                      <span className="whitespace-nowrap">{dataBr(x.vencimento)}</span>
                      {x.paga && x.pago_em && (
                        <span className="text-xs whitespace-nowrap text-texto-suave">
                          {' '}
                          · paga em {dataBr(x.pago_em)}
                        </span>
                      )}
                    </span>
                    <span className="mr-auto text-sm font-semibold tabular-nums sm:mr-0">
                      {formatarReais(x.valor_centavos)}
                    </span>
                    <button
                      type="button"
                      disabled={gravando}
                      aria-label={`Parcela ${x.numero}: ${x.paga ? 'paga' : vencida ? 'a receber' : 'a vencer'}. ${x.paga ? 'Marcar como não paga' : 'Marcar como paga'}`}
                      onClick={() =>
                        void gravar(() => pedir('marcarParcelas', { ids: [x.id], paga: !x.paga }))
                      }
                      className={`h-8 w-24 rounded-ui px-2 text-center text-xs font-semibold whitespace-nowrap ${
                        x.paga
                          ? 'bg-sucesso-fundo text-sucesso'
                          : vencida
                            ? 'bg-perigo-fundo text-perigo'
                            : 'bg-superficie text-texto-suave'
                      }`}
                    >
                      {x.paga ? 'Paga' : vencida ? 'A receber' : 'A vencer'}
                    </button>
                    {x.paga && (
                      <button
                        type="button"
                        onClick={() => void recibo(p, x)}
                        aria-label={`Recibo da parcela ${x.numero}`}
                        className={estiloBotao({ variante: 'link', tamanho: 'pequeno' })}
                      >
                        <Receipt size={14} aria-hidden />
                        Recibo
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </article>
        );
      })}

      {documento && (
        <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
          {'gerando' in documento && (
            <span className="text-texto-suave">
              Gerando o PDF… na primeira vez leva alguns segundos.
            </span>
          )}
          {'numero' in documento && (
            <>
              <span>Recibo nº {documento.numero} pronto.</span>
              <Botao variante="primaria" onClick={() => void entregar(documento.arquivo)}>
                Abrir o PDF
              </Botao>
              <Botao variante="fantasma" tamanho="pequeno" onClick={() => setDocumento(undefined)}>
                Fechar
              </Botao>
            </>
          )}
          {'erro' in documento && (
            <span className="text-perigo" role="alert">
              {documento.erro}{' '}
              {documento.semProfissional && (
                <Link to="/configuracoes/profissional" className="text-primaria">
                  Preencher agora
                </Link>
              )}
            </span>
          )}
        </div>
      )}
    </section>
  );
}

function NovoPacote({
  ficha,
  fechar,
  criado,
}: {
  ficha: FichaPaciente;
  fechar: () => void;
  criado: () => Promise<void>;
}) {
  const hoje = hojeLocal();
  const [tipo, setTipo] = useState<TipoPacote>('sessoes');
  const [quantidade, setQuantidade] = useState('10');
  const [inicio, setInicio] = useState(hoje);
  const [valor, setValor] = useState(
    ficha.valor_sessao_centavos
      ? ((ficha.valor_sessao_centavos * 10) / 100).toFixed(2).replace('.', ',')
      : '',
  );
  const [parcelas, setParcelas] = useState('1');
  const [vencimento, setVencimento] = useState('');
  const [descricao, setDescricao] = useState('');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);

  const centavos = lerReais(valor);
  const n = Number(parcelas);
  let previa = '';
  try {
    if (centavos && Number.isInteger(n) && n >= 1) {
      const lista = dividirParcelas(centavos, n, vencimento || inicio);
      const primeira = lista[0];
      previa =
        n === 1
          ? `Uma parcela de ${formatarReais(centavos)} em ${dataBr(vencimento || inicio)}`
          : `${n} parcelas de ${formatarReais(lista[1]?.valor_centavos ?? 0)}${primeira && primeira.valor_centavos !== lista[1]?.valor_centavos ? ` (a 1ª de ${formatarReais(primeira.valor_centavos)})` : ''}, todo mês a partir de ${dataBr(vencimento || inicio)}`;
    }
  } catch {
    previa = '';
  }

  async function criar(e: FormEvent) {
    e.preventDefault();
    const q = Number(quantidade);
    setGravando(true);
    try {
      await pedir('criarPacote', {
        pacienteId: ficha.id,
        dados: {
          tipo,
          descricao: descricao.trim() || null,
          sessoes_total: tipo === 'sessoes' ? q : null,
          meses: tipo === 'mensal' ? q : null,
          inicio,
          valor_total_centavos: centavos ?? 0,
          parcelas: n,
          primeiro_vencimento: vencimento || null,
        },
      });
      await criado();
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') setErros(erro.campos);
      else throw erro;
    } finally {
      setGravando(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void criar(e)}
      noValidate
      aria-label="Novo pacote"
      className="flex flex-col gap-3 rounded-2xl bg-superficie p-3"
    >
      <div className="w-full sm:w-80">
        <Segmentado<TipoPacote>
          rotulo="Tipo de pacote"
          valor={tipo}
          aoMudar={(t) => {
            setTipo(t);
            setQuantidade(t === 'mensal' ? '1' : '10');
            if (t === 'mensal') setParcelas('1');
          }}
          opcoes={[
            { valor: 'sessoes', rotulo: 'N sessões' },
            { valor: 'mensal', rotulo: 'Mensalidade' },
          ]}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <CampoTexto
          rotulo={tipo === 'mensal' ? 'Quantos meses' : 'Quantas sessões'}
          type="number"
          min={1}
          inputMode="numeric"
          value={quantidade}
          onChange={(e) => {
            setQuantidade(e.target.value);
            if (tipo === 'mensal') setParcelas(e.target.value);
          }}
          erro={erros.sessoes_total ?? erros.meses}
        />
        <CampoTexto
          rotulo="Início"
          type="date"
          value={inicio}
          onChange={(e) => setInicio(e.target.value)}
          erro={erros.inicio}
          ajuda={
            tipo === 'mensal'
              ? 'As sessões deste dia até o fim do último mês entram na mensalidade.'
              : 'As sessões a partir deste dia consomem o pacote.'
          }
        />
        <CampoTexto
          rotulo="Valor total"
          inputMode="decimal"
          placeholder="1.200,00"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          erro={erros.valor}
          ajuda="O valor do pacote inteiro. Na mensalidade, todos os meses somados."
        />
        <CampoTexto
          rotulo="Parcelas"
          type="number"
          min={1}
          max={36}
          inputMode="numeric"
          value={parcelas}
          onChange={(e) => setParcelas(e.target.value)}
          erro={erros.parcelas}
        />
        <CampoTexto
          rotulo="1º vencimento"
          type="date"
          value={vencimento}
          onChange={(e) => setVencimento(e.target.value)}
          erro={erros.primeiro_vencimento}
          ajuda="Vazio = o dia do início. As outras vencem no mesmo dia dos meses seguintes."
        />
        <CampoTexto
          rotulo="Nome (opcional)"
          placeholder={tipo === 'mensal' ? 'Mensalidade' : `Pacote de ${quantidade || 'N'} sessões`}
          value={descricao}
          maxLength={60}
          onChange={(e) => setDescricao(e.target.value)}
        />
      </div>
      {previa && <p className="m-0 text-xs text-texto-suave">{previa}.</p>}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" variante="primaria" disabled={gravando}>
          Criar pacote
        </Botao>
        <Botao variante="fantasma" onClick={fechar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}
