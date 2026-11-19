// Formulário de suporte (/suporte): manda o relato para /api/suporte. Só o que a pessoa digita,
// a versão do app (se veio do app, em ?v=) e o tempo que a página ficou aberta (contra robôs).
const aberta = Date.now();
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const versao = (params.get('v') || '').slice(0, 40);
const origem = params.get('o') === 'app' ? 'app' : 'site';

$('mensagem').addEventListener('input', () => {
  $('contador').textContent = `${$('mensagem').value.length} de 3000`;
});

function dizer(texto, tipo) {
  const s = $('status');
  s.textContent = texto;
  s.className = tipo || '';
}

$('form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const mensagem = $('mensagem').value.trim();
  if (mensagem.length < 10) {
    dizer('Conte um pouco mais (pelo menos 10 letras).', 'erro');
    $('mensagem').focus();
    return;
  }
  $('enviar').disabled = true;
  dizer('Enviando…');
  try {
    const r = await fetch('/api/suporte', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: new FormData($('form')).get('tipo'),
        mensagem,
        contato: $('contato').value.trim(),
        site: $('site').value,
        versao,
        origem,
        aberta: Date.now() - aberta,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.mensagem || 'Não deu para enviar agora. Tente de novo.');
    $('form').reset();
    $('contador').textContent = '0 de 3000';
    dizer('Recebemos o seu relato. Obrigado por ajudar a melhorar o Psixia!', 'ok');
  } catch (e) {
    dizer(e.message, 'erro');
  } finally {
    $('enviar').disabled = false;
  }
});
