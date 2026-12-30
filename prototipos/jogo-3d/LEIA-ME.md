# Rascunho do jogo novo em 3D

Um pedaço do Capão (a rua da Budega, o parque e a clareira da figueira) com o Birim e a Cuca, tudo feito do zero em 3D.
**Não entra no jogo:** serve para o dono ver, andar no celular e medir, e para o plano (`docs/JOGO-3D.md`) não ser chute.
Feito pela [arte] em 30/12. Lê o mapa e o pintor do chão do jogo de hoje, sem mudar nada neles.

## Abrir no computador
Na pasta do projeto, depois do `npm install`:

```bash
node prototipos/jogo-3d/comum/serve.mjs 5180
```

E abra http://127.0.0.1:5180/cena/teste.html (`?hora=noite` ou `dia`, `?q=0` a `3` fixa a qualidade).

## O que tem em cada pasta
| Pasta | O que é |
|---|---|
| `cena/` | O jogo do rascunho (`jogo.js`), a página (`index.html` + `plano.html`) e os scripts de foto, conferência e montagem |
| `comum/` | O estilo de quadrinho (três tons, contorno, luz por hora) e o servidor de arquivos |
| `heroi/`, `cuca/` | Como o Birim, o arco, a Cuca e o caldeirão são feitos (Python) |
| `cenario/`, `mata/` | A rua, as casas, a praça e o chão (`cidade.js`, `chao.js`, `atlas.js`); as árvores e plantas (`mata.js`, `pecas.mjs`) |
| `pecas/` | Os modelos prontos (GLB): é só isso que o jogo baixa |

## Refazer as peças
- **Mata:** `node mata/gera.mjs` (só Node).
- **Birim:** `node heroi/anim.cjs` (tira os movimentos aprovados do 2.5D), depois `python heroi/monta.py` e
  `python heroi/arco.py` (Python com `numpy` e `pillow`).
- **Cuca e caldeirão:** `python cuca/cuca.py` e `python cuca/caldeirao.py` (Python com `bpy`, o Blender em forma de
  biblioteca, grátis).

## Montar a página
1. `node cena/assa.cjs` pinta o chão e a folha de desenhos e guarda em `cena/pronto/` (o celular só baixa).
2. As imagens da página vão em `cena/figuras/` (a arte aprovada e cinco fotos de `cena/fotos.cjs`; não ficam no projeto).
3. `node cena/monta.mjs` junta tudo em `cena/saida/`.

## Conferir a página pronta
| Comando | O que prova |
|---|---|
| `node cena/celular.cjs <pasta das fotos> deitado` (ou `empe`, `pc`) | A visita inteira, com as travas do claude.ai |
| `node cena/dedos.cjs <pasta das fotos>` | Dois dedos ao mesmo tempo, pinça, atirar andando, trocar a hora, o 3D derrubado |
| `node cena/passeio.cjs <pasta das fotos>` | O passeio sozinho não enrosca em nada |
| `node cena/aparelho.cjs fraco` (ou `travado`, `semdb`, `lento`, `memoria`, `caiu`, `fonte`, `niveis`, `semwebgl`) | Um celular de mentira: a medida acerta, a memória não cresce, os avisos certos aparecem |

Os scripts `.cjs` usam o Playwright (`NODE_PATH` apontando para ele).
