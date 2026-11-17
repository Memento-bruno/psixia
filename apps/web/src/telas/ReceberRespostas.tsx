// Receber respostas (ADR 0026): a psicóloga cola o link ou a mensagem que o paciente mandou, ou
// abre o arquivo .psixia-resposta. O texto vai para o worker do banco, que abre com a chave privada
// do pedido e grava no lugar certo; a tela só vê o resultado.
//
// Quem abre o link de volta (`#/receber/<resposta>`) cai aqui e a resposta entra sozinha; depois o
// endereço volta a ser só `#/receber`, para a resposta não ficar no histórico do navegador.
import { EXTENSAO_RESPOSTA, NOME_TIPO_PEDIDO } from '@psixia/core';
import { Botao, estiloBotao } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { CircleAlert, CircleCheck, FileUp, Inbox } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ResultadoRecebimento } from '../banco/envelope';
import { CabecalhoInterno } from './comum';

const MAX_ARQUIVO = 2 * 1024 * 1024;

type Chegada = { resultados: ResultadoRecebimento[] } | { erro: string };

async function abrirNoBanco(conteudo: string): Promise<Chegada> {
  try {
    const resultados = await pedir('receberRespostas', { texto: conteudo });
    return resultados.length
      ? { resultados }
      : { erro: 'Não achei nenhuma resposta do Psixia nesse texto. Confira se copiou tudo.' };
  } catch (e) {
    return { erro: e instanceof ErroBanco ? e.message : 'Não deu para receber agora.' };
  }
}

/**
 * A resposta que chegou pelo link de volta. Fica fora da tela: ao tirar a resposta do endereço a
 * tela pode ser montada de novo, e a nova mostra o que entrou.
 */
let chegando: { envelope: string; promessa: Promise<Chegada>; em: number } | undefined;

export function TelaReceber({ envelope }: { envelope?: string | undefined }) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<ResultadoRecebimento[]>();
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const mostrar = useCallback((c: Chegada) => {
    if ('erro' in c) {
      setErro(c.erro);
      setResultados(undefined);
    } else {
      setErro('');
      setResultados(c.resultados);
      setTexto('');
    }
  }, []);

  async function receber(conteudo: string) {
    setErro('');
    setOcupado(true);
    mostrar(await abrirNoBanco(conteudo));
    setOcupado(false);
  }

  useEffect(() => {
    if (envelope && chegando?.envelope !== envelope) {
      // O texto inteiro do endereço, como chegou (o parâmetro da rota já vem decodificado).
      chegando = {
        envelope,
        promessa: abrirNoBanco(`${envelope} ${window.location.hash}`),
        em: Date.now(),
      };
      // Tira a resposta do endereço (e do histórico do navegador).
      window.history.replaceState(window.history.state, '', '#/receber');
    }
    const atual = chegando;
    if (!atual || Date.now() - atual.em > 60_000) return;
    let vivo = true;
    setOcupado(true);
    void atual.promessa.then((c) => {
      if (!vivo) return;
      mostrar(c);
      // Mostrada na tela sem a resposta no endereço: não aparece de novo na próxima visita.
      if (!envelope && chegando === atual) chegando = undefined;
      setOcupado(false);
    });
    return () => {
      vivo = false;
    };
  }, [envelope, mostrar]);

  async function abrirArquivos(arquivos: FileList | null) {
    if (!arquivos?.length) return;
    const textos: string[] = [];
    for (const a of arquivos) {
      if (a.size > MAX_ARQUIVO) {
        setErro(`O arquivo ${a.name} é grande demais para ser uma resposta do Psixia.`);
        return;
      }
      textos.push(await a.text());
    }
    await receber(textos.join('\n'));
  }

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Pacientes', link: { to: '/pacientes' } }}
        titulo="Receber respostas"
        info="Cole aqui o link ou a mensagem que o paciente mandou pelo WhatsApp ou e-mail, ou abra o arquivo que ele mandou. A resposta chega trancada e só abre neste consultório, com a chave do pedido. Cada resposta entra uma vez só."
      />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
        <section className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5">
          <label htmlFor="resposta-colada" className="text-sm font-medium">
            Link ou mensagem do paciente
          </label>
          <textarea
            id="resposta-colada"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={5}
            placeholder="Cole aqui"
            className="rounded-ui border border-transparent bg-superficie px-3 py-2.5 text-[15px] break-all text-texto outline-none focus:border-primaria"
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Botao
              variante="primaria"
              disabled={ocupado || !texto.trim()}
              onClick={() => void receber(texto)}
            >
              <Inbox size={16} aria-hidden /> {ocupado ? 'Abrindo…' : 'Receber'}
            </Botao>
            <label className={estiloBotao({ variante: 'secundaria' })}>
              <FileUp size={16} aria-hidden /> Abrir arquivo
              <input
                type="file"
                multiple
                accept={`${EXTENSAO_RESPOSTA},.solaf-resposta,text/plain,application/octet-stream`}
                className="sr-only"
                onChange={(e) => {
                  void abrirArquivos(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {erro && (
            <p role="alert" className="m-0 text-sm text-perigo">
              {erro}
            </p>
          )}
        </section>
        {resultados && resultados.length > 0 && (
          <section aria-label="O que chegou" className="flex flex-col gap-2">
            {resultados.map((r, i) => {
              const ok = r.resultado === 'recebido';
              return (
                <article
                  // biome-ignore lint/suspicious/noArrayIndexKey: lista só de leitura
                  key={i}
                  className="flex gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
                >
                  {ok ? (
                    <CircleCheck size={20} className="mt-0.5 shrink-0 text-sucesso" aria-hidden />
                  ) : (
                    <CircleAlert size={20} className="mt-0.5 shrink-0 text-aviso" aria-hidden />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <p className="m-0 text-sm font-semibold">
                      {[r.paciente, r.tipo ? (r.titulo ?? NOME_TIPO_PEDIDO[r.tipo]) : null]
                        .filter(Boolean)
                        .join(' · ') || 'Resposta'}
                    </p>
                    <p className="m-0 text-sm text-texto-suave">{r.mensagem}</p>
                    {r.pacienteId && (
                      <Link
                        to="/pacientes/$id"
                        params={{ id: r.pacienteId }}
                        search={{ secao: 'casa' }}
                        className={`${estiloBotao({ variante: 'link', tamanho: 'pequeno' })} -ml-2.5 w-fit`}
                      >
                        Abrir na ficha
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </>
  );
}
