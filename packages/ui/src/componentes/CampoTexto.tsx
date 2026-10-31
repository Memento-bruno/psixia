import {
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
} from 'react';

type Comum = {
  rotulo: string;
  /** Texto de ajuda abaixo do campo. */
  ajuda?: string | undefined;
  /** Mensagem de erro (deixa o campo vermelho e é lida pelo leitor de tela). */
  erro?: string | undefined;
};

export type CampoTextoProps = InputHTMLAttributes<HTMLInputElement> &
  Comum & { ref?: Ref<HTMLInputElement> };
export type CampoAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> &
  Comum & { ref?: Ref<HTMLTextAreaElement> };
export type CampoEscolhaProps = SelectHTMLAttributes<HTMLSelectElement> &
  Comum & { opcoes: readonly { valor: string; rotulo: string }[] };

const borda = (erro: string | undefined) => (erro ? 'border-perigo' : 'border-transparent');
const BASE =
  'rounded-ui border bg-superficie px-3 text-[15px] text-texto outline-none focus:border-primaria';

/** Rótulo em cima, ajuda e erro embaixo; o mesmo para todo tipo de campo. */
function Moldura({
  rotulo,
  ajuda,
  erro,
  className,
  id,
  campo,
}: Comum & {
  className: string;
  id: string | undefined;
  campo: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode;
}) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  const idDescricao = `${idCampo}-descricao`;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={idCampo} className="text-sm font-medium">
        {rotulo}
      </label>
      {campo({
        id: idCampo,
        ...(erro ? { 'aria-invalid': true } : {}),
        ...(erro || ajuda ? { 'aria-describedby': idDescricao } : {}),
      })}
      {(erro || ajuda) && (
        <p id={idDescricao} className={`m-0 text-xs ${erro ? 'text-perigo' : 'text-texto-suave'}`}>
          {erro ?? ajuda}
        </p>
      )}
    </div>
  );
}

/** Campo de texto com rótulo em cima, ajuda e erro embaixo. */
export function CampoTexto({ rotulo, ajuda, erro, className = '', id, ...resto }: CampoTextoProps) {
  return (
    <Moldura
      {...{ rotulo, ajuda, erro, className, id }}
      campo={(a) => <input {...a} className={`h-11 ${BASE} ${borda(erro)}`} {...resto} />}
    />
  );
}

/** Texto longo (evolução, observações). */
export function CampoArea({ rotulo, ajuda, erro, className = '', id, ...resto }: CampoAreaProps) {
  return (
    <Moldura
      {...{ rotulo, ajuda, erro, className, id }}
      campo={(a) => (
        <textarea {...a} rows={4} className={`py-2.5 ${BASE} ${borda(erro)}`} {...resto} />
      )}
    />
  );
}

/** Lista de opções (sexo, escolaridade). */
export function CampoEscolha({
  rotulo,
  ajuda,
  erro,
  className = '',
  id,
  opcoes,
  ...resto
}: CampoEscolhaProps) {
  return (
    <Moldura
      {...{ rotulo, ajuda, erro, className, id }}
      campo={(a) => (
        <select {...a} className={`h-11 ${BASE} ${borda(erro)}`} {...resto}>
          {opcoes.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
      )}
    />
  );
}
