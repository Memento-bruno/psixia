// Botões de copiar (grupo fiscal, 06/11): o Pix copia e cola da cobrança e os campos da NFS-e.
// Depois de copiar, o botão diz "Copiado" por um instante; se o navegador recusar, mostra o texto
// para copiar à mão.
import type { RecebedorPix } from '@psixia/core';
import { Botao, type TamanhoBotao, type VarianteBotao } from '@psixia/ui';
import { Check, Copy, QrCode } from 'lucide-react';
import { useEffect, useState } from 'react';
import { pixDaCobranca } from '../app/fiscal';
import { copiarTexto } from '../app/pix';

export function BotaoCopiar({
  texto,
  rotulo = 'Copiar',
  rotuloAcessivel,
  variante = 'secundaria',
  tamanho = 'pequeno',
  icone,
}: {
  texto: string;
  rotulo?: string;
  rotuloAcessivel?: string;
  variante?: VarianteBotao;
  tamanho?: TamanhoBotao;
  icone?: 'pix';
}) {
  const [estado, setEstado] = useState<'parado' | 'copiado' | 'falhou'>('parado');
  useEffect(() => {
    if (estado !== 'copiado') return;
    const t = setTimeout(() => setEstado('parado'), 2000);
    return () => clearTimeout(t);
  }, [estado]);
  const Icone = estado === 'copiado' ? Check : icone === 'pix' ? QrCode : Copy;
  return (
    <span className="inline-flex flex-col gap-1">
      <Botao
        variante={variante}
        tamanho={tamanho}
        {...(rotuloAcessivel ? { 'aria-label': rotuloAcessivel } : {})}
        disabled={!texto}
        onClick={() => void copiarTexto(texto).then((ok) => setEstado(ok ? 'copiado' : 'falhou'))}
      >
        <Icone size={14} aria-hidden />
        {estado === 'copiado' ? 'Copiado' : rotulo}
      </Botao>
      {estado === 'falhou' && (
        <input
          readOnly
          aria-label="Texto para copiar"
          value={texto}
          onFocus={(e) => e.currentTarget.select()}
          className="h-8 w-56 max-w-full rounded-ui border border-borda bg-superficie px-2 text-xs"
        />
      )}
    </span>
  );
}

/** "Copiar Pix": o copia e cola do valor em aberto. Sem Pix configurado, não aparece. */
export function BotaoPix({
  pix,
  centavos,
  nome,
  tamanho = 'pequeno',
}: {
  pix: RecebedorPix | null;
  centavos: number;
  nome: string;
  tamanho?: TamanhoBotao;
}) {
  const codigo = pixDaCobranca(pix, centavos);
  if (!codigo) return null;
  return (
    <BotaoCopiar
      texto={codigo}
      rotulo="Copiar Pix"
      rotuloAcessivel={`Copiar Pix de ${nome}`}
      tamanho={tamanho}
      icone="pix"
    />
  );
}
