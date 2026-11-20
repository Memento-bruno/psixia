// Lixeira: pacientes, sessões e itens da pasta restrita mandados para lá continuam guardados e
// podem voltar com um toque. Daqui também se apaga de vez (06/11), com a trava dos 5 anos de guarda
// do CFP: o que ainda está no prazo fica marcado e só sai com a confirmação explícita.
import { dataBr } from '@psixia/core';
import { Botao, Etiqueta } from '@psixia/ui';
import { Lock, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ItemLixeira } from '../banco/lixeira';
import { CabecalhoInterno, Carregando, CorpoTela, LISTA_CARTAO, Vazio } from './comum';

const NOME_TIPO: Record<ItemLixeira['tipo'], (i: ItemLixeira) => string> = {
  paciente: (i) => `Paciente ${i.detalhe}`,
  sessao: (i) => i.detalhe,
  anexo: (i) => i.detalhe,
};

export function TelaLixeira() {
  const app = useSessao();
  const [itens, setItens] = useState<ItemLixeira[]>();
  const [erro, setErro] = useState<string>();
  const [ocupado, setOcupado] = useState<string>();
  const [esvaziando, setEsvaziando] = useState(false);
  const [mesmoNaGuarda, setMesmoNaGuarda] = useState(false);
  const [aviso, setAviso] = useState<string>();

  const carregar = useCallback(() => pedir('listarLixeira', {}).then(setItens), []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function restaurar(item: ItemLixeira) {
    setOcupado(item.id);
    setErro(undefined);
    try {
      await pedir('restaurarDaLixeira', { tipo: item.tipo, id: item.id });
      await Promise.all([carregar(), app.recarregar()]);
    } catch (falha) {
      // Horário já reservado para outra sessão: a sessão fica na lixeira e a tela diz por quê.
      if (falha instanceof ErroBanco && falha.codigo === 'invalido')
        setErro(Object.values(falha.campos).join(' '));
      else throw falha;
    } finally {
      setOcupado(undefined);
    }
  }

  async function apagar(lista: ItemLixeira[], naGuarda: boolean) {
    setOcupado('todos');
    setAviso(undefined);
    try {
      const r = await pedir('apagarDeVez', {
        itens: lista.map((i) => ({ tipo: i.tipo, id: i.id })),
        mesmoNaGuarda: naGuarda,
      });
      setAviso(
        `${r.apagados} ${r.apagados === 1 ? 'item apagado' : 'itens apagados'} de vez.${
          r.mantidosNaGuarda
            ? ` ${r.mantidosNaGuarda} no prazo de guarda ${r.mantidosNaGuarda === 1 ? 'ficou' : 'ficaram'} na lixeira.`
            : ''
        }`,
      );
      setEsvaziando(false);
      setMesmoNaGuarda(false);
      await carregar();
    } finally {
      setOcupado(undefined);
    }
  }

  /** Um item só: a pergunta, com o aviso da guarda quando for o caso. */
  async function apagarUm(item: ItemLixeira) {
    const pergunta = `Apagar de vez ${item.tipo === 'paciente' ? `${item.titulo} e todo o prontuário` : `“${item.titulo}, ${item.detalhe}”`}? Não dá para desfazer.`;
    const texto = item.guardaAte
      ? `${pergunta}\n\nAtenção: prontuário no prazo de guarda até ${dataBr(item.guardaAte)}. A Resolução CFP 01/2009 pede a guarda por no mínimo 5 anos desde o último atendimento.\n\nApagar de vez mesmo assim?`
      : pergunta;
    if (!window.confirm(texto)) return;
    await apagar([item], true);
  }

  const naGuarda = itens?.filter((i) => i.guardaAte) ?? [];

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Lixeira"
        info="O que está aqui não aparece nas listas nem nas contas, mas continua guardado. Um paciente restaurado volta com as sessões dele. Apagar de vez limpa o conteúdo neste e nos outros aparelhos da conta; os backups já baixados continuam com ele."
        acao={
          itens &&
          itens.length > 0 &&
          !esvaziando && (
            <Botao variante="perigo" onClick={() => setEsvaziando(true)}>
              <Trash2 size={16} aria-hidden />
              Esvaziar a lixeira
            </Botao>
          )
        }
      />
      <CorpoTela>
        {erro && (
          <p role="alert" className="m-0 rounded-ui bg-perigo-fundo px-3 py-2 text-sm text-perigo">
            {erro}
          </p>
        )}
        {aviso && (
          <p role="status" className="m-0 rounded-ui bg-sucesso-fundo p-3 text-sm text-sucesso">
            {aviso}
          </p>
        )}
        {esvaziando && itens && (
          <section
            aria-label="Esvaziar a lixeira"
            className="m-0 flex flex-col gap-3 rounded-2xl border border-perigo/40 bg-superficie-elevada p-4"
          >
            <p className="m-0 text-sm">
              {itens.length} {itens.length === 1 ? 'item' : 'itens'} na lixeira.
              {naGuarda.length > 0 &&
                ` ${naGuarda.length} ainda ${naGuarda.length === 1 ? 'está' : 'estão'} no prazo de guarda de 5 anos (marcados com o cadeado) e ficam, a não ser que você marque abaixo.`}
            </p>
            {naGuarda.length > 0 && (
              <label className="flex gap-2 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">
                <input
                  type="checkbox"
                  checked={mesmoNaGuarda}
                  onChange={(e) => setMesmoNaGuarda(e.target.checked)}
                />
                <span>
                  Apagar também os que estão no prazo de guarda. Sei que a Resolução CFP 01/2009
                  pede a guarda do prontuário por 5 anos desde o último atendimento.
                </span>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <Botao
                variante="perigo"
                disabled={
                  ocupado !== undefined || (naGuarda.length === itens.length && !mesmoNaGuarda)
                }
                onClick={() => void apagar(itens, mesmoNaGuarda)}
              >
                {mesmoNaGuarda || naGuarda.length === 0
                  ? 'Apagar tudo de vez'
                  : `Apagar de vez os ${itens.length - naGuarda.length} fora da guarda`}
              </Botao>
              <Botao
                variante="fantasma"
                onClick={() => {
                  setEsvaziando(false);
                  setMesmoNaGuarda(false);
                }}
              >
                Cancelar
              </Botao>
            </div>
          </section>
        )}
        {itens === undefined ? (
          <Carregando />
        ) : itens.length === 0 ? (
          <Vazio>A lixeira está vazia.</Vazio>
        ) : (
          <ul className={LISTA_CARTAO} aria-label="Itens na lixeira">
            {itens.map((item) => (
              <li
                key={`${item.tipo}:${item.id}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-borda-suave px-4 py-2.5"
              >
                <span className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
                  <span className="truncate text-[15px] font-semibold">{item.titulo}</span>
                  <span className="text-xs text-texto-suave tabular-nums">
                    {NOME_TIPO[item.tipo](item)} · na lixeira desde {dataBr(item.diaExcluido)}
                  </span>
                  {(item.guardaAte || item.pedidoExclusao) && (
                    <span className="flex flex-wrap gap-1.5 pt-0.5">
                      {item.guardaAte && (
                        <Etiqueta
                          tom="aviso"
                          titulo="Prazo de guarda do prontuário (Res. CFP 01/2009)"
                        >
                          <Lock size={12} aria-hidden />
                          Guarda até {dataBr(item.guardaAte)}
                        </Etiqueta>
                      )}
                      {item.pedidoExclusao && (
                        <Etiqueta tom="info" titulo="O paciente pediu a exclusão (LGPD)">
                          Pedido de exclusão: apagar a partir de {dataBr(item.pedidoExclusao)}
                        </Etiqueta>
                      )}
                    </span>
                  )}
                </span>
                <span className="flex gap-2">
                  <Botao
                    disabled={ocupado !== undefined}
                    onClick={() => void restaurar(item)}
                    aria-label={`Restaurar ${item.tipo === 'paciente' ? item.titulo : `${item.titulo}, ${item.detalhe}`}`}
                  >
                    <RotateCcw size={16} aria-hidden />
                    Restaurar
                  </Botao>
                  <Botao
                    variante="apagar"
                    icone
                    disabled={ocupado !== undefined}
                    onClick={() => void apagarUm(item)}
                    aria-label={`Apagar de vez ${item.tipo === 'paciente' ? item.titulo : `${item.titulo}, ${item.detalhe}`}`}
                    title="Apagar de vez"
                  >
                    <Trash2 size={16} aria-hidden />
                  </Botao>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CorpoTela>
    </>
  );
}
