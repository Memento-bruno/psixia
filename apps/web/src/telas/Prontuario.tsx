// Anamnese e histórico médico/psicológico: as mesmas perguntas do app antigo, editáveis, com
// rascunho guardado enquanto se digita e seções que abrem e fecham.
import { dataBr } from '@psieasy/core';
import { Botao, CampoArea, Segmentado } from '@psieasy/ui';
import { type FormEvent, useEffect, useState } from 'react';
import { useRascunho } from '../app/rascunho';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { Formulario, TipoFormulario, ValorCampo } from '../banco/formularios';
import { AvisoRascunho, Carregando } from './comum';

type Valores = Record<string, ValorCampo>;
type SimNao = 'sim' | 'nao';

const VAZIO: ValorCampo = { texto: null, sim: null };

export function FormularioClinico({
  pacienteId,
  tipo,
  aoSalvar,
}: {
  pacienteId: string;
  tipo: TipoFormulario;
  aoSalvar?: () => void;
}) {
  const app = useSessao();
  const [form, setForm] = useState<Formulario>();
  const [valores, setValores] = useState<Valores>({});
  const [gravando, setGravando] = useState(false);
  const [salvoEm, setSalvoEm] = useState<string>();

  useEffect(() => {
    setForm(undefined);
    pedir('obterFormulario', { pacienteId, tipo }).then((f) => {
      setValores(f.valores);
      setForm(f);
    });
  }, [pacienteId, tipo]);

  const rascunho = useRascunho(`${tipo}:${pacienteId}`, valores, setValores, form !== undefined);

  if (!form) return <Carregando />;

  const valor = (id: string) => valores[id] ?? VAZIO;
  const mudar = (id: string, v: Partial<ValorCampo>) => {
    setSalvoEm(undefined);
    setValores((atual) => ({ ...atual, [id]: { ...(atual[id] ?? VAZIO), ...v } }));
  };

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setGravando(true);
    try {
      await pedir('salvarFormulario', { pacienteId, tipo, valores });
      await rascunho.salvo(valores);
      setSalvoEm(new Date().toISOString());
      await app.recarregar();
      aoSalvar?.();
    } finally {
      setGravando(false);
    }
  }

  const preenchidos = (campos: Formulario['secoes'][number]['campos']) =>
    campos.filter((c) => {
      const v = valor(c.id);
      return v.sim !== null || (v.texto ?? '').trim() !== '';
    }).length;

  return (
    <form onSubmit={(e) => void salvar(e)} className="flex flex-col gap-3 px-4 py-4">
      <AvisoRascunho rascunho={rascunho} />
      <div className="flex flex-wrap items-center gap-3">
        <Botao type="submit" variante="primaria" disabled={gravando}>
          {gravando ? 'Salvando…' : `Salvar ${tipo === 'anamnese' ? 'anamnese' : 'histórico'}`}
        </Botao>
        <span className="text-xs text-texto-suave" role="status">
          {salvoEm
            ? 'Salvo.'
            : form.preenchidoEm
              ? `Atualizado em ${dataBr(form.preenchidoEm)}`
              : 'Ainda não preenchido.'}
        </span>
      </div>
      {form.secoes.map((secao, i) => (
        <details
          key={secao.titulo}
          open={i === 0 || preenchidos(secao.campos) > 0}
          className="rounded-ui border border-borda"
        >
          <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-sm font-semibold">
            {secao.titulo}
            <span className="text-xs font-normal text-texto-suave">
              {preenchidos(secao.campos)} de {secao.campos.length}
            </span>
          </summary>
          <div className="grid gap-3 border-t border-borda px-3 py-3 lg:grid-cols-2">
            {secao.campos.map((c) => {
              if (c.mostrarSe && valor(c.mostrarSe).sim !== true) return null;
              const v = valor(c.id);
              if (c.tipo === 'sim_nao')
                return (
                  <div key={c.id} className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">
                      {c.alerta && <span aria-hidden>{c.alerta} </span>}
                      {c.rotulo}
                    </span>
                    <Segmentado<SimNao>
                      rotulo={c.rotulo}
                      valor={v.sim === null ? null : v.sim ? 'sim' : 'nao'}
                      aoMudar={(s) => mudar(c.id, { sim: s === 'sim' })}
                      opcoes={[
                        { valor: 'sim', rotulo: 'Sim' },
                        { valor: 'nao', rotulo: 'Não' },
                      ]}
                    />
                    {v.texto && (
                      <p className="m-0 text-xs text-texto-suave">Do app antigo: {v.texto}</p>
                    )}
                  </div>
                );
              return (
                <CampoArea
                  key={c.id}
                  rotulo={c.rotulo}
                  value={v.texto ?? ''}
                  onChange={(e) => mudar(c.id, { texto: e.target.value })}
                  rows={3}
                  className={
                    tipo === 'anamnese' && c.chave === 'plano_terapia' ? 'lg:col-span-2' : ''
                  }
                />
              );
            })}
          </div>
        </details>
      ))}
      <Botao type="submit" variante="primaria" disabled={gravando} className="w-fit">
        {gravando ? 'Salvando…' : `Salvar ${tipo === 'anamnese' ? 'anamnese' : 'histórico'}`}
      </Botao>
    </form>
  );
}
