// Configurações › Tarefas para casa (envelope cifrado, ADR 0026): a pequena biblioteca de tarefas
// que a psicóloga manda entre as sessões. Começa com quatro textos escritos para o Psixia
// (registro de pensamentos, respiração, exposição gradual, registro de atividades); ela muda,
// apaga e cria as dela. Fica em `configuracoes` e sincroniza.
import {
  type CampoEnvelope,
  type ModeloTarefa,
  TAREFAS_PADRAO,
  type TipoCampoEnvelope,
} from '@psixia/core';
import { Botao, CampoArea, CampoEscolha, CampoTexto } from '@psixia/ui';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ErroBanco, pedir } from '../banco/cliente';
import { CabecalhoInterno, Carregando } from './comum';

const TIPOS: { valor: TipoCampoEnvelope; rotulo: string }[] = [
  { valor: 'texto_longo', rotulo: 'Texto longo' },
  { valor: 'texto_curto', rotulo: 'Texto curto' },
  { valor: 'escala', rotulo: 'Nota de 0 a 10' },
  { valor: 'numero', rotulo: 'Número' },
  { valor: 'sim_nao', rotulo: 'Sim ou não' },
  { valor: 'data', rotulo: 'Data' },
];

const novoId = () => Math.random().toString(36).slice(2, 10);

export function TelaTarefas() {
  const [tarefas, setTarefas] = useState<ModeloTarefa[]>();
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');

  useEffect(() => {
    void pedir('tarefasDaBiblioteca', {}).then(setTarefas);
  }, []);

  if (!tarefas) return <Carregando />;

  const mudar = (i: number, t: Partial<ModeloTarefa>) =>
    setTarefas(tarefas.map((x, j) => (j === i ? { ...x, ...t } : x)));
  const mudarCampo = (i: number, k: number, c: Partial<CampoEnvelope>) => {
    const t = tarefas[i];
    if (!t) return;
    mudar(i, { campos: t.campos.map((x, j) => (j === k ? ({ ...x, ...c } as CampoEnvelope) : x)) });
  };

  async function salvar() {
    setErro('');
    setAviso('');
    try {
      await pedir('salvarTarefas', { tarefas: tarefas ?? [] });
      setTarefas(await pedir('tarefasDaBiblioteca', {}));
      setAviso('Biblioteca salva.');
    } catch (e) {
      setErro(
        e instanceof ErroBanco && Object.keys(e.campos).length
          ? Object.values(e.campos).join(' ')
          : (e as Error).message,
      );
    }
  }

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Tarefas para casa"
        info="As tarefas que você manda pelo link da ficha (seção De casa). O paciente lê o texto, responde as perguntas e a resposta aparece no cartão da próxima sessão. Mudar aqui não muda o que já foi mandado."
        acao={
          <Botao variante="primaria" onClick={() => void salvar()}>
            Salvar
          </Botao>
        }
      />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
        {(aviso || erro) && (
          <p
            role={erro ? 'alert' : 'status'}
            className={`m-0 text-sm ${erro ? 'text-perigo' : 'text-sucesso'}`}
          >
            {erro || aviso}
          </p>
        )}
        {tarefas.map((t, i) => (
          <section
            key={t.id}
            aria-label={t.titulo || 'Tarefa sem título'}
            className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5"
          >
            <div className="flex items-end gap-2">
              <CampoTexto
                rotulo="Título"
                value={t.titulo}
                onChange={(e) => mudar(i, { titulo: e.target.value })}
                className="flex-1"
              />
              <Botao
                variante="apagar"
                icone
                aria-label={`Apagar a tarefa ${t.titulo}`}
                onClick={() => setTarefas(tarefas.filter((_, j) => j !== i))}
              >
                <Trash2 size={16} aria-hidden />
              </Botao>
            </div>
            <CampoArea
              rotulo="O que o paciente lê"
              value={t.instrucao}
              onChange={(e) => mudar(i, { instrucao: e.target.value })}
            />
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-1 p-0 text-sm font-medium">Perguntas</legend>
              {t.campos.map((c, k) => (
                <div
                  key={c.id}
                  className="grid grid-cols-1 gap-2 rounded-ui bg-superficie p-2 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end"
                >
                  <CampoTexto
                    rotulo={`Pergunta ${k + 1}`}
                    value={c.rotulo}
                    onChange={(e) => mudarCampo(i, k, { rotulo: e.target.value })}
                  />
                  <CampoEscolha
                    rotulo="Resposta"
                    value={c.tipo}
                    opcoes={TIPOS}
                    onChange={(e) =>
                      mudarCampo(i, k, {
                        tipo: e.target.value as TipoCampoEnvelope,
                        ...(e.target.value === 'escala' ? { min: 0, max: 10 } : {}),
                      })
                    }
                  />
                  <Botao
                    variante="apagar"
                    icone
                    aria-label={`Tirar a pergunta ${k + 1}`}
                    onClick={() => mudar(i, { campos: t.campos.filter((_, j) => j !== k) })}
                  >
                    <Trash2 size={16} aria-hidden />
                  </Botao>
                </div>
              ))}
              <Botao
                variante="fantasma"
                tamanho="medio"
                className="w-fit"
                onClick={() =>
                  mudar(i, {
                    campos: [...t.campos, { id: novoId(), rotulo: '', tipo: 'texto_longo' }],
                  })
                }
              >
                <Plus size={16} aria-hidden /> Pergunta
              </Botao>
            </fieldset>
          </section>
        ))}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Botao
            onClick={() =>
              setTarefas([
                ...tarefas,
                {
                  id: novoId(),
                  titulo: 'Nova tarefa',
                  instrucao: '',
                  campos: [{ id: novoId(), rotulo: 'Como foi?', tipo: 'texto_longo' }],
                },
              ])
            }
          >
            <Plus size={16} aria-hidden /> Nova tarefa
          </Botao>
          <Botao
            variante="fantasma"
            onClick={() => {
              const faltam = TAREFAS_PADRAO.filter((p) => !tarefas.some((t) => t.id === p.id));
              setTarefas([...tarefas, ...faltam.map((p) => structuredClone(p))]);
            }}
          >
            <RotateCcw size={16} aria-hidden /> Trazer de volta as do Psixia
          </Botao>
        </div>
      </div>
    </>
  );
}
