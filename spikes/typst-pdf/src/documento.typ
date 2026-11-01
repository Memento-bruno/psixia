// Molde único do recibo e da declaração, reproduzindo o PDF da versão antiga 1.0.6.0
// (financeiro_sessao._gerar_pdf_padrao): A4, borda arredondada a 2 cm, logo no canto,
// título centralizado, texto corrido, assinatura, nome, CRP e data de emissão.
// Os dados chegam por sys.inputs.dados (JSON), nunca por concatenação de texto.

#let d = json(bytes(sys.inputs.dados))

#set document(title: d.titulo, author: d.profissional.nome)
#set page(
  paper: "a4",
  margin: (x: 2.8cm, top: 2.6cm, bottom: 2.6cm),
  background: place(
    top + left,
    dx: 2cm,
    dy: 2cm,
    rect(width: 100% - 4cm, height: 100% - 4cm, radius: 20pt, stroke: 1.5pt),
  ),
)
#set text(font: "Inter", size: 12pt, lang: "pt", region: "BR")
#set par(justify: true, leading: 0.75em)

#place(top + left, dx: -0.3cm, dy: -0.3cm, image("/logo.svg", height: 60pt))

#v(1.4cm)
#align(center, text(size: 16pt, weight: "bold", upper(d.titulo)))
#v(1.6cm)

#d.texto

#v(1fr)
#align(center)[
  #image("/assinatura.png", width: 160pt, height: 60pt, fit: "contain")
  #v(-0.4em)
  #line(length: 7cm, stroke: 0.8pt)
  #set text(size: 11pt)
  #d.profissional.nome \
  CRP: #d.profissional.crp \
  Data: #d.emissao
]
#v(1.2cm)
