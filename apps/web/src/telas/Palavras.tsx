// Configurações > Palavras ignoradas: as que não entram nas "palavras mais frequentes" do painel (as
// "palavras da bolha" do app antigo). As comuns do português já ficam de fora sem precisar listar.
import { Botao, CampoTexto } from '@psixia/ui';
import { X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { pedir } from '../banco/cliente';
import { CabecalhoInterno, Carregando, CorpoTela, SECAO } from './comum';

export function TelaPalavras() {
  const [palavras, setPalavras] = useState<string[]>();
  const [nova, setNova] = useState('');
  const [filtro, setFiltro] = useState('');

  useEffect(() => {
    pedir('palavrasIgnoradas', {}).then(setPalavras);
  }, []);

  async function gravar(lista: string[]) {
    await pedir('salvarPalavrasIgnoradas', { palavras: lista });
    setPalavras(await pedir('palavrasIgnoradas', {}));
  }

  function adicionar(e: FormEvent) {
    e.preventDefault();
    const novas = nova
      .split(/[,;\s]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (!novas.length || !palavras) return;
    setNova('');
    void gravar([...palavras, ...novas]);
  }

  if (!palavras) return <Carregando />;
  const visiveis = palavras.filter((p) => p.includes(filtro.toLocaleLowerCase('pt-BR').trim()));
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Palavras ignoradas"
        info="Não aparecem nas palavras mais frequentes do painel."
      />
      <CorpoTela>
        <section className={SECAO}>
          <form onSubmit={adicionar} className="flex items-end gap-2">
            <CampoTexto
              rotulo="Ignorar a palavra"
              value={nova}
              onChange={(e) => setNova(e.target.value)}
              placeholder="Ex.: terapia, semana"
              className="flex-1"
            />
            <Botao type="submit" variante="primaria">
              Adicionar
            </Botao>
          </form>
          {palavras.length > 12 && (
            <div>
              <CampoTexto
                rotulo="Procurar na lista"
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
              />
            </div>
          )}
          {palavras.length === 0 ? (
            <p className="m-0 text-sm text-texto-suave">
              Nenhuma. Palavras comuns como "que", "para" e "não" já ficam de fora sozinhas.
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Palavras ignoradas">
              {visiveis.map((p) => (
                <li
                  key={p}
                  className="inline-flex items-center gap-1 rounded-ui bg-superficie py-1 pr-1 pl-2.5 text-sm"
                >
                  {p}
                  <button
                    type="button"
                    aria-label={`Voltar a contar "${p}"`}
                    onClick={() => void gravar(palavras.filter((x) => x !== p))}
                    className="inline-flex size-6 items-center justify-center rounded text-texto-suave hover:bg-borda"
                  >
                    <X size={14} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </CorpoTela>
    </>
  );
}
