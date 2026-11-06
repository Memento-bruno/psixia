// Lixeira: pacientes e sessões mandados para lá continuam guardados (prazo de guarda do CFP) e
// podem voltar com um toque. Não há "apagar de vez" nesta fase.
import { dataBr } from '@psixia/core';
import { Botao } from '@psixia/ui';
import { RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ItemLixeira } from '../banco/lixeira';
import { CabecalhoInterno, Carregando } from './comum';

export function TelaLixeira() {
  const app = useSessao();
  const [itens, setItens] = useState<ItemLixeira[]>();
  const [restaurando, setRestaurando] = useState<string>();
  const [erro, setErro] = useState<string>();

  const carregar = useCallback(() => pedir('listarLixeira', {}).then(setItens), []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function restaurar(item: ItemLixeira) {
    setRestaurando(item.id);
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
      setRestaurando(undefined);
    }
  }

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Lixeira"
        info="O que está aqui não aparece nas listas nem nas contas, mas continua guardado. Um paciente restaurado volta com as sessões dele."
      />
      {erro && (
        <p role="alert" className="m-4 rounded-ui bg-perigo-fundo px-3 py-2 text-sm text-perigo">
          {erro}
        </p>
      )}
      {itens === undefined ? (
        <Carregando />
      ) : itens.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-texto-suave">A lixeira está vazia.</p>
      ) : (
        <ul className="m-0 list-none border-t border-borda p-0" aria-label="Itens na lixeira">
          {itens.map((item) => (
            <li
              key={`${item.tipo}:${item.id}`}
              className="flex items-center gap-3 border-b border-borda-suave px-4 py-2.5"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[15px] font-semibold">{item.titulo}</span>
                <span className="text-xs text-texto-suave tabular-nums">
                  {item.tipo === 'paciente' ? `Paciente ${item.detalhe}` : item.detalhe} · na
                  lixeira desde {dataBr(item.diaExcluido)}
                </span>
              </span>
              <Botao
                disabled={restaurando !== undefined}
                onClick={() => void restaurar(item)}
                aria-label={`Restaurar ${item.tipo === 'paciente' ? item.titulo : `${item.titulo}, ${item.detalhe}`}`}
              >
                <RotateCcw size={16} aria-hidden />
                Restaurar
              </Botao>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
