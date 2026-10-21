import { aplicarTema, Cabecalho, lerTema, Segmentado, type Tema } from '@psieasy/ui';
import { useState } from 'react';

export function TelaMais() {
  const [tema, setTema] = useState<Tema>(lerTema);
  const mudarTema = (t: Tema) => {
    aplicarTema(t);
    setTema(t);
  };
  return (
    <>
      <Cabecalho titulo="Mais" />
      <section className="flex flex-col gap-2 px-4 py-4">
        <h2 className="m-0 text-sm font-semibold">Aparência</h2>
        <Segmentado<Tema>
          rotulo="Tema"
          valor={tema}
          aoMudar={mudarTema}
          opcoes={[
            { valor: 'claro', rotulo: 'Claro' },
            { valor: 'escuro', rotulo: 'Escuro' },
            { valor: 'automatico', rotulo: 'Automático' },
          ]}
        />
        <p className="m-0 text-xs text-texto-suave">
          Automático segue o tema do celular ou do computador.
        </p>
      </section>
    </>
  );
}
