// Lembretes do Início (grupo G, 06/11): pedido de exclusão (LGPD) cujo prazo de guarda já acabou e
// cadastro e-Psi vencido ou perto de vencer. Sem nada a lembrar, não aparece.
import { dataBr, hojeLocal } from '@psixia/core';
import { Link } from '@tanstack/react-router';
import { ShieldCheck, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { situacaoEpsi } from '../app/conformidade';
import { pedir } from '../banco/cliente';
import type { CadastroEpsi, LembretePedido } from '../banco/conformidade';

export function LembretesConformidade() {
  const [pedidos, setPedidos] = useState<LembretePedido[]>([]);
  const [epsi, setEpsi] = useState<CadastroEpsi | null>(null);
  useEffect(() => {
    void pedir('listarPedidosExclusao', {})
      .then((l) => setPedidos(l.filter((p) => p.liberado)))
      .catch(() => undefined);
    void pedir('obterConfigConformidade', {})
      .then((c) => setEpsi(c.epsi))
      .catch(() => undefined);
  }, []);
  const s = situacaoEpsi(epsi, hojeLocal());
  const epsiAviso = epsi && (s === 'vencido' || s === 'vencendo');
  if (pedidos.length === 0 && !epsiAviso) return null;
  return (
    <div className="flex flex-col gap-2 px-4 pt-3">
      {pedidos.map((p) => (
        <p
          key={p.pacienteId}
          role="status"
          className="m-0 flex items-start gap-2 rounded-ui bg-aviso-fundo px-3 py-2 text-sm text-aviso"
        >
          <ShieldCheck size={16} aria-hidden className="mt-0.5 shrink-0" />
          <span>
            Pedido de exclusão de{' '}
            <Link
              to="/pacientes/$id"
              params={{ id: p.pacienteId }}
              search={{ secao: 'prontuario' }}
              className="font-semibold text-aviso"
            >
              {p.nome}
            </Link>
            : a guarda acabou em {dataBr(p.aPartirDe)}, já pode apagar.
          </span>
        </p>
      ))}
      {epsiAviso && (
        <p
          role="status"
          className="m-0 flex items-start gap-2 rounded-ui bg-aviso-fundo px-3 py-2 text-sm text-aviso"
        >
          <Video size={16} aria-hidden className="mt-0.5 shrink-0" />
          <span>
            Seu cadastro e-Psi {s === 'vencido' ? 'venceu' : 'vence'} em{' '}
            {epsi.validade ? dataBr(epsi.validade) : ''}.{' '}
            <Link to="/configuracoes/profissional" className="font-semibold text-aviso">
              Atualizar
            </Link>
          </span>
        </p>
      )}
    </div>
  );
}
