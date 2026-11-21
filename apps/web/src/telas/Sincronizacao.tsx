// Sincronização com a nuvem do psicólogo (Fase 3): a situação, os aparelhos do consultório e os
// conflitos de texto clínico. Desde 28/10 (ADR 0018), liga sozinha ao entrar pela conta.
import { dataBr } from '@psixia/core';
import { Botao, CampoArea, Info } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { Cloud, CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { acessoDaConta, contaRecusada, recusarAcesso } from '../app/conta';
import { type EstadoRodada, useSincronia } from '../app/sincronia';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ModoDeEntrada } from '../banco/protocolo';
import type { ConflitoTela } from '../banco/sincronia';
import { type Acesso, provedorLembrado } from '../nuvem/conta';
import { BotoesConta, NOME_CONTA, PASTA_DA_CONTA } from './Conta';
import { CabecalhoInterno, Carregando, CorpoTela, SECAO, Vazio } from './comum';

/** `2026-10-21T17:30:00Z` → `21/10/2026 às 14:30` (no relógio do aparelho). */
export function quando(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${dataBr(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`)} às ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const mensagemErro = (e: unknown) =>
  e instanceof ErroBanco && e.codigo === 'nuvem_sem_acesso'
    ? 'O acesso à conta venceu. Entre de novo (botão acima) e tente outra vez.'
    : e instanceof TypeError
      ? 'Sem conexão com a conta. Confira a internet e tente de novo.'
      : (e as Error).message;

function TextoRodada({ rodada }: { rodada: EstadoRodada }) {
  switch (rodada.tipo) {
    case 'rodando':
      return <>Sincronizando…</>;
    case 'sem_internet':
      return <>Sem internet. O que mudar fica guardado e vai quando a conexão voltar.</>;
    case 'entrar_de_novo':
      return <>O acesso à conta venceu. Toque para entrar de novo.</>;
    case 'outra_conta':
      return <>{rodada.mensagem}</>;
    case 'erro':
      return <>A última tentativa deu erro: {rodada.mensagem}</>;
    case 'ok':
      return (
        <>
          Sincronizado {quando(rodada.em)}
          {rodada.resumo.enviadas + rodada.resumo.recebidas > 0
            ? ` (${rodada.resumo.enviadas} enviadas, ${rodada.resumo.recebidas} recebidas)`
            : ''}
          .
        </>
      );
    default:
      return null;
  }
}

/** Aparelho perdido ou roubado: deixa de valer no consultório e não abre mais pela conta. */
function DesligarAparelho({
  aparelho,
  aoDesligar,
}: {
  aparelho: { id: string; nome: string };
  aoDesligar: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string>();

  async function desligar() {
    setOcupado(true);
    setErro(undefined);
    try {
      const acesso = await acessoDaConta();
      if (!acesso) throw new Error('Entre de novo na conta (botão acima) e tente outra vez.');
      await pedir('syncDesligarAparelho', {
        provedor: acesso.provedor,
        token: acesso.token,
        aparelho: aparelho.id,
      });
      aoDesligar();
    } catch (falha) {
      setErro(mensagemErro(falha));
      setOcupado(false);
    }
  }

  if (!aberto) {
    return (
      <button
        type="button"
        className="mt-1 w-fit text-sm text-perigo"
        onClick={() => setAberto(true)}
      >
        Desligar {aparelho.nome} (perdido ou roubado)
      </button>
    );
  }
  return (
    <div className="mt-2 flex flex-col gap-3">
      <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
        {aparelho.nome} deixa de valer no consultório: o que ele ainda mandar é ignorado, e ele não
        abre mais pela conta (os dados dele se apagam quando tentar). Também tire o acesso dele na
        própria conta: na conta Google, em Segurança › Seus dispositivos; na Microsoft, em
        Dispositivos.
      </p>
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Botao type="button" onClick={() => setAberto(false)}>
          Cancelar
        </Botao>
        <Botao variante="perigo" disabled={ocupado} onClick={() => void desligar()}>
          {ocupado ? 'Desligando…' : `Desligar ${aparelho.nome}`}
        </Botao>
      </div>
    </div>
  );
}

export function TelaSincronizacao() {
  const { situacao, rodada, rodar } = useSincronia();
  const [modo, setModo] = useState<ModoDeEntrada | null>();
  useEffect(() => {
    void pedir('modoDeEntrada', {}).then(setModo);
  }, []);
  const provedor = modo?.modo === 'conta' ? modo.provedor : provedorLembrado();
  const [contaErrada, setContaErrada] = useState<string>();

  async function reconectar(acesso: Acesso) {
    setContaErrada(undefined);
    // A conta escolhida na tela do Google precisa ser a do consultório: só então a renovação fica
    // guardada e a rodada usa o acesso novo.
    try {
      await pedir('syncConferirConta', { provedor: acesso.provedor, token: acesso.token });
    } catch (e) {
      if (contaRecusada(e)) {
        await recusarAcesso(acesso);
        setContaErrada(e.message);
        return;
      }
      // Sem internet (ou outro erro): a rodada mostra o que houve.
      await rodar();
      return;
    }
    if (acesso.renovacao) await pedir('guardarRenovacaoDaConta', { renovacao: acesso.renovacao });
    await rodar();
  }

  const resumo = rodada.tipo === 'ok' ? rodada.resumo : undefined;
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Sincronização"
      />
      {!situacao ? (
        <Carregando />
      ) : !situacao.ligada ? (
        <p className="m-0 px-4 py-6 text-sm text-texto-suave lg:px-6">
          A sincronização liga sozinha quando o aparelho entra pela conta Google ou Microsoft.
        </p>
      ) : (
        <CorpoTela colunas>
          <section className={SECAO}>
            <p className="m-0 flex items-center gap-2 text-sm font-semibold">
              {rodada.tipo === 'sem_internet' ? (
                <CloudOff size={16} aria-hidden />
              ) : (
                <Cloud size={16} aria-hidden className="text-primaria" />
              )}
              {provedor
                ? `Sincroniza pelo ${PASTA_DA_CONTA[provedor]} da conta ${NOME_CONTA[provedor]}`
                : 'Sincronização ligada'}
            </p>
            <p className="m-0 text-sm" role="status">
              <TextoRodada rodada={rodada} />
            </p>
            {situacao.pendentes > 0 && rodada.tipo !== 'rodando' && (
              <p className="m-0 text-xs text-texto-suave">
                {situacao.pendentes === 1
                  ? '1 alteração deste aparelho esperando para ir.'
                  : `${situacao.pendentes} alterações deste aparelho esperando para ir.`}
              </p>
            )}
            {resumo && resumo.recusados.length > 0 && (
              <p className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo" role="alert">
                {resumo.recusados.length} arquivo(s) da nuvem foram recusados porque não conferem
                (alterados por alguém ou danificados). Nada deles entrou neste aparelho.
              </p>
            )}
            {resumo?.relogioAdiantado && (
              <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
                Um dos aparelhos está com a data ou a hora adiantada em mais de um dia. Acerte o
                relógio dele para as edições ficarem na ordem certa.
              </p>
            )}
            {contaErrada && (
              <p className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo" role="alert">
                {contaErrada}
              </p>
            )}
            {(rodada.tipo === 'entrar_de_novo' || rodada.tipo === 'outra_conta' || contaErrada) &&
            provedor ? (
              <div className="w-fit">
                <BotoesConta
                  provedores={[provedor]}
                  reconectar
                  aoAcesso={(a) => void reconectar(a)}
                />
              </div>
            ) : (
              <Botao
                className="w-fit"
                disabled={rodada.tipo === 'rodando'}
                onClick={() => void rodar(true)}
              >
                <RefreshCw size={16} aria-hidden />
                Sincronizar agora
              </Botao>
            )}
          </section>
          {situacao.conflitos > 0 && (
            <Link
              to="/configuracoes/conflitos"
              className="flex items-center gap-2 rounded-2xl bg-aviso-fundo p-4 text-sm text-aviso no-underline xl:col-span-2"
            >
              <TriangleAlert size={16} aria-hidden />
              {situacao.conflitos === 1
                ? '1 texto foi escrito em dois aparelhos ao mesmo tempo. Ver e escolher.'
                : `${situacao.conflitos} textos foram escritos em dois aparelhos ao mesmo tempo. Ver e escolher.`}
            </Link>
          )}
          <section className={SECAO}>
            <div className="flex items-center gap-1.5">
              <h2 className="m-0 text-sm font-semibold">Aparelhos do consultório</h2>
              <Info rotulo="Como pôr outro aparelho">
                Para pôr outro aparelho, abra o Psixia nele e entre com a mesma conta.
              </Info>
            </div>
            <ul className="m-0 list-none p-0">
              {situacao.aparelhos.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-col border-b border-borda-suave py-2.5 last:border-b-0"
                >
                  <span className="text-[15px] font-semibold">
                    {a.nome}
                    {a.esteAparelho ? ' (este aparelho)' : ''}
                  </span>
                  <span className="text-xs text-texto-suave">
                    {a.desligadoEm
                      ? `Desligado em ${quando(a.desligadoEm)}`
                      : `Entrou em ${quando(a.pareadoEm)}`}
                  </span>
                  {!a.esteAparelho && !a.desligadoEm && (
                    <DesligarAparelho aparelho={a} aoDesligar={() => void rodar(true)} />
                  )}
                </li>
              ))}
            </ul>
          </section>
        </CorpoTela>
      )}
    </>
  );
}

function CartaoConflito({ c, aoResolver }: { c: ConflitoTela; aoResolver: () => void }) {
  const [texto, setTexto] = useState(() =>
    c.versoes.map((v) => `[${v.nomeAparelho}, ${quando(v.em)}]\n${v.valor ?? ''}`).join('\n\n'),
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string>();

  async function salvar(final: string | null) {
    setSalvando(true);
    setErro(undefined);
    try {
      await pedir('resolverConflito', {
        tabela: c.tabela,
        registro: c.registro,
        campo: c.campo,
        texto: final,
      });
      aoResolver();
    } catch (e) {
      setErro((e as Error).message);
      setSalvando(false);
    }
  }

  return (
    <li className={SECAO}>
      <div className="flex flex-col gap-0.5">
        {c.pacienteId ? (
          <Link
            to="/pacientes/$id"
            params={{ id: c.pacienteId }}
            className="text-[15px] font-semibold text-texto"
          >
            {c.paciente}
          </Link>
        ) : (
          <span className="text-[15px] font-semibold">{c.paciente}</span>
        )}
        <span className="text-xs text-texto-suave">{c.onde}</span>
      </div>
      {c.versoes.map((v) => (
        <div key={v.hlc} className="flex flex-col gap-2 rounded-ui bg-superficie p-3">
          <span className="text-xs text-texto-suave">
            Escrito no {v.nomeAparelho}, {quando(v.em)}
          </span>
          <p className="m-0 whitespace-pre-wrap text-sm">{v.valor || '(vazio)'}</p>
          <Botao className="w-fit" disabled={salvando} onClick={() => void salvar(v.valor)}>
            Ficar com esta
          </Botao>
        </div>
      ))}
      <CampoArea
        rotulo="Ou escreva a versão final"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={8}
        erro={erro}
      />
      <Botao
        variante="primaria"
        className="w-fit"
        disabled={salvando}
        onClick={() => void salvar(texto)}
      >
        Salvar a versão final
      </Botao>
    </li>
  );
}

export function TelaConflitos() {
  const sync = useSincronia();
  const [lista, setLista] = useState<ConflitoTela[]>();
  const carregar = useCallback(() => pedir('conflitos', {}).then(setLista), []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Sincronização', link: { to: '/configuracoes/sincronizacao' } }}
        titulo="Textos em conflito"
        info="Estes textos foram escritos em dois aparelhos sem um ver o outro. Nada foi perdido: as duas versões estão aqui. Escolha uma ou escreva a versão final; ela vale em todos os aparelhos."
      />
      {lista === undefined ? (
        <Carregando />
      ) : lista.length === 0 ? (
        <CorpoTela>
          <Vazio>Nenhum conflito.</Vazio>
        </CorpoTela>
      ) : (
        <ul className="m-0 grid list-none grid-cols-1 items-start gap-4 px-4 pt-4 pb-8 lg:px-6 xl:grid-cols-2">
          {lista.map((c) => (
            <CartaoConflito
              key={`${c.tabela}:${c.registro}:${c.campo}`}
              c={c}
              aoResolver={() => {
                void carregar();
                void sync.atualizar().then(() => sync.rodar(true));
              }}
            />
          ))}
        </ul>
      )}
    </>
  );
}
