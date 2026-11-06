// Molde do relatório de um formulário (anamnese, histórico…): cabeçalho com logo, paciente,
// seções com pergunta e resposta na ordem do formulário, e assinatura no fim. Os dados chegam por
// sys.inputs.dados (JSON), nunca colados no código do molde; o texto entra como texto, sem marcação.

#let d = json(bytes(sys.inputs.dados))
#let tem-logo = sys.inputs.at("logo", default: "") != ""
#let tem-assinatura = sys.inputs.at("assinatura", default: "") != ""
#let azul = rgb(d.at("cor", default: "#2549b8"))
#let suave = rgb("#555a66")

// Sem paciente (documentos da psicóloga: aviso de privacidade, carta da guarda), só o título.
#let tem-paciente = d.at("paciente", default: none) != none
#set document(
  title: if tem-paciente { d.titulo + " · " + d.paciente.nome } else { d.titulo },
  author: d.profissional.nome,
)
#set page(
  paper: "a4",
  margin: (x: 2.2cm, top: 2.2cm, bottom: 2.4cm),
  footer: context [
    #set text(size: 8.5pt, fill: suave)
    #if tem-paciente [#d.paciente.nome · ]#d.titulo
    #h(1fr)
    página #counter(page).display() de #counter(page).final().first()
  ],
)
#set text(font: "Inter", size: 10.5pt, lang: "pt", region: "BR")
#set par(justify: false, leading: 0.65em)

// Texto vindo do banco: cada linha vira uma linha, sem interpretar nada.
#let linhas(t) = t.split("\n").map(l => [#l]).join(linebreak())

#grid(
  columns: (1fr, auto),
  align: (left + horizon, right + horizon),
  [
    #text(size: 17pt, weight: "bold", d.titulo) \
    #text(size: 9.5pt, fill: suave, d.sobre)
  ],
  if tem-logo { image(sys.inputs.logo, height: 46pt) },
)
#v(0.4cm)
#if tem-paciente {
  block(
    width: 100%,
    inset: (x: 10pt, y: 8pt),
    radius: 6pt,
    stroke: 0.6pt + rgb("#d5d9e2"),
    [
      #text(weight: "bold", d.paciente.nome) #h(8pt) #text(fill: suave, d.paciente.codigo)
      #if d.paciente.nascimento != none [ #h(8pt) #text(fill: suave)[Nascimento: #d.paciente.nascimento] ]
    ],
  )
}

#for s in d.secoes [
  #v(0.5cm)
  #block(below: 0.3cm, text(size: 12pt, weight: "bold", fill: azul, s.titulo))
  #line(length: 100%, stroke: 0.5pt + rgb("#d5d9e2"))
  #for item in s.itens [
    #block(breakable: true, above: 0.45cm, [
      #text(size: 9.5pt, weight: "bold", fill: suave, item.pergunta) \
      #linhas(item.resposta)
    ])
  ]
]

#v(1.4cm)
#block(width: 100%, breakable: false, [
  #align(right, d.localData)
  #v(0.8cm)
  #align(center)[
    #if tem-assinatura {
      image(sys.inputs.assinatura, width: 140pt, height: 52pt, fit: "contain")
      v(-0.4em)
    } else {
      v(46pt)
    }
    #line(length: 7cm, stroke: 0.8pt)
    #set text(size: 10pt)
    #d.profissional.nome \
    CRP #d.profissional.crp
  ]
])
