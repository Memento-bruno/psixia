// Molde do recibo e da declaração (Typst). Mantém o desenho do PsiEasy antigo: A4, borda
// arredondada, logo no canto, título, texto corrido, assinatura, nome, CRP e local e data.
// Os dados chegam por sys.inputs.dados (JSON), nunca colados no código do molde.

#let d = json(bytes(sys.inputs.dados))
#let cor = rgb(d.at("cor", default: "#2549b8"))
#let tem-logo = sys.inputs.at("logo", default: "") != ""
#let tem-assinatura = sys.inputs.at("assinatura", default: "") != ""

#set document(title: d.titulo, author: d.profissional.nome)
#set page(
  paper: "a4",
  margin: (x: 2.8cm, top: 2.6cm, bottom: 2.6cm),
  background: place(
    top + left,
    dx: 2cm,
    dy: 2cm,
    rect(width: 100% - 4cm, height: 100% - 4cm, radius: 20pt, stroke: 1.2pt + cor),
  ),
)
#set text(font: "Inter", size: 12pt, lang: "pt", region: "BR")
#set par(justify: true, leading: 0.8em)

#if tem-logo {
  place(top + left, dx: -0.3cm, dy: -0.3cm, image(sys.inputs.logo, height: 60pt))
}

#v(1.6cm)
#align(center, text(size: 16pt, weight: "bold", fill: cor, upper(d.titulo)))
#v(1.6cm)

// Linha em branco no texto = parágrafo novo; quebra simples = linha nova (modelos da psicóloga).
#for (i, paragrafo) in d.texto.split("\n\n").enumerate() {
  if i > 0 { parbreak() }
  paragrafo.split("\n").join(linebreak())
}

#v(1.2cm)
#align(right, d.localData)

#v(1fr)
#align(center)[
  #if tem-assinatura {
    image(sys.inputs.assinatura, width: 160pt, height: 60pt, fit: "contain")
    v(-0.4em)
  } else {
    v(60pt)
  }
  #line(length: 7cm, stroke: 0.8pt)
  #set text(size: 11pt)
  #d.profissional.nome \
  CRP #d.profissional.crp
  #if d.profissional.cpf != none [ \ CPF #d.profissional.cpf ]
  #if d.profissional.at("cnpj", default: none) != none [ \ CNPJ #d.profissional.cnpj ]
]
#v(1.2cm)
#if d.profissional.at("contato", default: none) != none {
  place(bottom + center, dy: 1.2cm, text(size: 9pt, fill: rgb("#555a66"), d.profissional.contato))
}
