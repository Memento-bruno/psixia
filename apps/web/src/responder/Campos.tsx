// Campos que o paciente preenche (cadastro, anamnese e tarefas). Os mesmos tipos do motor de
// formulários, numa versão simples para o celular: tudo empilhado, alvos de toque grandes.
import type { CampoEnvelope, Medicamento, ValorEnvelope } from '@psixia/core';
import { Botao, CampoArea, CampoTexto, Info } from '@psixia/ui';
import { Plus, Trash2 } from 'lucide-react';
import { useId } from 'react';

type Props = {
  campo: CampoEnvelope;
  valor: ValorEnvelope | undefined;
  aoMudar: (v: ValorEnvelope) => void;
};

function Rotulo({ campo, id }: { campo: CampoEnvelope; id?: string }) {
  return (
    <div className="flex items-center gap-1.5">
      {id ? (
        <label htmlFor={id} className="text-sm font-medium">
          {campo.rotulo}
        </label>
      ) : (
        <span className="text-sm font-medium">{campo.rotulo}</span>
      )}
      {campo.ajuda && <Info rotulo="Explicação da pergunta">{campo.ajuda}</Info>}
    </div>
  );
}

const opcao = (ativo: boolean) =>
  `flex min-h-11 cursor-pointer items-center gap-2.5 rounded-ui border px-3 py-2 text-sm ${
    ativo ? 'border-primaria bg-info-fundo font-semibold' : 'border-borda bg-superficie-elevada'
  }`;

function SimNao({ campo, valor, aoMudar }: Props) {
  const nome = useId();
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0">
        <Rotulo campo={campo} />
      </legend>
      <div className="grid grid-cols-2 gap-2">
        {[
          { v: true, r: 'Sim' },
          { v: false, r: 'Não' },
        ].map((o) => (
          <label key={o.r} className={opcao(valor?.sim === o.v)}>
            <input
              type="radio"
              name={nome}
              checked={valor?.sim === o.v}
              onChange={() => aoMudar({ ...valor, sim: o.v })}
              className="size-4 accent-[var(--primaria)]"
            />
            {o.r}
          </label>
        ))}
      </div>
      {campo.tipo === 'sim_nao_detalhe' && valor?.sim === true && (
        <CampoArea
          rotulo="Conte um pouco mais"
          value={valor.texto ?? ''}
          onChange={(e) => aoMudar({ ...valor, texto: e.target.value })}
        />
      )}
    </fieldset>
  );
}

function Escolhas({ campo, valor, aoMudar }: Props) {
  const nome = useId();
  const multipla = campo.tipo === 'multipla_escolha';
  const lista = valor?.lista ?? [];
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0">
        <Rotulo campo={campo} />
      </legend>
      {(campo.escolhas ?? []).map((e) => {
        const ativo = multipla ? lista.includes(e) : valor?.texto === e;
        return (
          <label key={e} className={opcao(ativo)}>
            <input
              type={multipla ? 'checkbox' : 'radio'}
              name={nome}
              checked={ativo}
              onChange={() =>
                aoMudar(
                  multipla
                    ? { lista: ativo ? lista.filter((x) => x !== e) : [...lista, e] }
                    : { texto: e },
                )
              }
              className="size-4 accent-[var(--primaria)]"
            />
            {e}
          </label>
        );
      })}
    </fieldset>
  );
}

function Escala({ campo, valor, aoMudar }: Props) {
  const min = campo.min ?? 0;
  const max = campo.max ?? 10;
  const pontos = Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i);
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0">
        <Rotulo campo={campo} />
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {pontos.map((n) => (
          <Botao
            key={n}
            tamanho="medio"
            variante={valor?.numero === n ? 'primaria' : 'secundaria'}
            aria-pressed={valor?.numero === n}
            onClick={() => aoMudar({ numero: n })}
            className="min-w-10"
          >
            {n}
          </Botao>
        ))}
      </div>
      {(campo.rotuloMin || campo.rotuloMax) && (
        <div className="flex justify-between gap-3 text-xs text-texto-suave">
          <span>
            {min} = {campo.rotuloMin ?? ''}
          </span>
          <span className="text-right">
            {max} = {campo.rotuloMax ?? ''}
          </span>
        </div>
      )}
    </fieldset>
  );
}

function Medicamentos({ campo, valor, aoMudar }: Props) {
  const lista: Medicamento[] = valor?.medicamentos?.length
    ? valor.medicamentos
    : [{ nome: '', dose: '', horario: '' }];
  const trocar = (i: number, m: Partial<Medicamento>) =>
    aoMudar({ medicamentos: lista.map((x, j) => (j === i ? { ...x, ...m } : x)) });
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-1.5 p-0">
        <Rotulo campo={campo} />
      </legend>
      {lista.map((m, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: a lista só cresce no fim
          key={i}
          className="grid grid-cols-1 gap-2 rounded-ui border border-borda p-2 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end"
        >
          <CampoTexto
            rotulo="Remédio"
            value={m.nome}
            onChange={(e) => trocar(i, { nome: e.target.value })}
          />
          <CampoTexto
            rotulo="Dose"
            value={m.dose}
            onChange={(e) => trocar(i, { dose: e.target.value })}
          />
          <CampoTexto
            rotulo="Horário"
            value={m.horario}
            onChange={(e) => trocar(i, { horario: e.target.value })}
          />
          <Botao
            variante="apagar"
            icone
            aria-label="Tirar este remédio"
            onClick={() => aoMudar({ medicamentos: lista.filter((_, j) => j !== i) })}
          >
            <Trash2 size={16} aria-hidden />
          </Botao>
        </div>
      ))}
      <Botao
        variante="fantasma"
        tamanho="medio"
        className="w-fit"
        onClick={() => aoMudar({ medicamentos: [...lista, { nome: '', dose: '', horario: '' }] })}
      >
        <Plus size={16} aria-hidden /> Outro remédio
      </Botao>
    </fieldset>
  );
}

export function CampoResposta(props: Props) {
  const { campo, valor, aoMudar } = props;
  const ajuda = campo.ajuda;
  switch (campo.tipo) {
    case 'instrucao':
      return (
        <p className="m-0 rounded-ui bg-superficie p-3 text-sm leading-relaxed whitespace-pre-wrap">
          {campo.rotulo}
        </p>
      );
    case 'texto_curto':
      return (
        <CampoTexto
          rotulo={campo.rotulo}
          ajuda={ajuda}
          value={valor?.texto ?? ''}
          maxLength={300}
          onChange={(e) => aoMudar({ texto: e.target.value })}
        />
      );
    case 'texto_longo':
      return (
        <CampoArea
          rotulo={campo.rotulo}
          ajuda={ajuda}
          value={valor?.texto ?? ''}
          maxLength={5000}
          onChange={(e) => aoMudar({ texto: e.target.value })}
        />
      );
    case 'data':
      return (
        <CampoTexto
          rotulo={campo.rotulo}
          ajuda={ajuda}
          type="date"
          value={valor?.data ?? ''}
          onChange={(e) => aoMudar({ data: e.target.value || null })}
        />
      );
    case 'numero':
      return (
        <CampoTexto
          rotulo={campo.rotulo}
          ajuda={ajuda}
          type="number"
          inputMode="decimal"
          value={valor?.numero ?? ''}
          onChange={(e) =>
            aoMudar({ numero: e.target.value === '' ? null : Number(e.target.value) })
          }
        />
      );
    case 'sim_nao':
    case 'sim_nao_detalhe':
      return <SimNao {...props} />;
    case 'escolha_unica':
    case 'multipla_escolha':
      return <Escolhas {...props} />;
    case 'escala':
      return <Escala {...props} />;
    case 'lista_medicamentos':
      return <Medicamentos {...props} />;
  }
}

/** Some com o campo que depende de um "sim" ainda não marcado. */
export const campoVisivel = (c: CampoEnvelope, valores: Record<string, ValorEnvelope>) =>
  !c.mostrarSe || valores[c.mostrarSe]?.sim === true;
