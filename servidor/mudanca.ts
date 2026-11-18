// Mudança para o domínio próprio (18/11, publicar/dominio.md). Depois da virada, o endereço antigo
// (workers.dev) manda as páginas para o endereço novo com 301; o que precisa continuar funcionando
// durante a mudança (APIs, voltas do login, o app antigo esperando subir tudo para a nuvem) fica.
// Sem a variável ENDERECO_NOVO no Worker, não faz nada.

/** A resposta de redirecionamento, ou null para seguir normalmente. */
export function paraOEnderecoNovo(
  req: Request,
  novo: string | undefined,
  manter: (caminho: string) => boolean,
): Response | null {
  if (!novo || (req.method !== 'GET' && req.method !== 'HEAD')) return null;
  const url = new URL(req.url);
  if (!url.hostname.endsWith('.workers.dev') || manter(url.pathname)) return null;
  return Response.redirect(`${novo.replace(/\/+$/, '')}${url.pathname}${url.search}`, 301);
}
