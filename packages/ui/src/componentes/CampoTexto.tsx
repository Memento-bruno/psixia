import { type InputHTMLAttributes, useId } from 'react';

export type CampoTextoProps = InputHTMLAttributes<HTMLInputElement> & {
  rotulo: string;
  /** Texto de ajuda abaixo do campo. */
  ajuda?: string;
  /** Mensagem de erro (deixa o campo vermelho e é lida pelo leitor de tela). */
  erro?: string | undefined;
};

/** Campo de texto com rótulo em cima, ajuda e erro embaixo. */
export function CampoTexto({ rotulo, ajuda, erro, className = '', id, ...resto }: CampoTextoProps) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  const idDescricao = `${idCampo}-descricao`;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={idCampo} className="text-sm font-medium">
        {rotulo}
      </label>
      <input
        id={idCampo}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro || ajuda ? idDescricao : undefined}
        className={`h-11 rounded-ui border bg-superficie px-3 text-[15px] text-texto outline-none focus:border-primaria ${
          erro ? 'border-perigo' : 'border-transparent'
        }`}
        {...resto}
      />
      {(erro || ajuda) && (
        <p id={idDescricao} className={`m-0 text-xs ${erro ? 'text-perigo' : 'text-texto-suave'}`}>
          {erro ?? ajuda}
        </p>
      )}
    </div>
  );
}
