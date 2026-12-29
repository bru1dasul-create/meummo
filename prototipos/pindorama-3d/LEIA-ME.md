# Teste 3D da Toca da Cuca ([arte], desde 17/12)

O dono aprovou testar o jogo em 3D numa parte pequena antes de decidir qualquer coisa: a Toca da Cuca, com o mesmo
Birim e a mesma câmera. Três etapas, cada uma termina numa pergunta de sim ou não para ele (veja o `docs/ROADMAP.md`,
"Teste 3D da Toca da Cuca"); empate fica o 2.5D. Fora do teste, o jogo é o de sempre.

## Ligar e desligar
- `http://localhost:5173/?3d` (ou `#3d`, em maiúscula ou minúscula): liga o teste neste navegador (fica guardado);
  `?2d` (ou `#2d`) desliga.
- Só vale na Caverna Sagrada e com WebGL 2. Se o 3D não abrir, o jogo abre no 2.5D de sempre (sem o selo); se der erro
  depois de aberto (ou o desenho não compilar no aparelho, ou a tela 3D se perder), volta sozinho para o 2.5D e o selo
  avisa.
- No selo "Teste 3D" (alto da tela): ↺ ↻ giram a câmera 45° (teclas `[` e `]`), ⟲ volta (tecla `\`), "2.5D" mostra o
  desenho de sempre no mesmo lugar, para comparar. As teclas valem pelo que está escrito nelas (no teclado ABNT2 também).
  Com `?3d&fps`, o selo mostra quanto cada parte custa (ms).

## Os arquivos
- `js/view3d.js`: a `PD.View3D`, que herda a view do 2.5D e troca só a pintura. Com o herói na Toca (desde a etapa
  2), tudo em 3D, na câmera de sempre e girando: o palco, a luz do fogo, os bonecos 3D e os quadros pintados pelo 2.5D;
  por cima, a camada 2D do próprio 2.5D (nomes, balões, avisos dos golpes). Fora da Toca, o 2.5D de sempre.
- `js/figura3d.js`: o boneco 3D. Cada peça do pintor do 2.5D (bolas com centro em 3D) vira um casco; a cada quadro o
  casco só é encaixado (giro e posição). O boné, os óculos e os olhos do Birim são peças à parte (`HeadExtras3D`). O
  detalhe do casco segue o tamanho do boneco na tela (`detailFor`: 3 níveis, mais grosso de longe); no preparo, o
  boneco é montado aos poucos (`buildSome` com prazo: cada quadro faz pelo menos uma peça, então sempre termina, mesmo
  num celular lento andando; o que não coube fica para o quadro seguinte). Quando o casco da cabeça muda de detalhe, o
  rosto (a altura dos olhos e das sobrancelhas) é achado de novo.
- `js/camera3d.js`: a câmera do 2.5D com giro (as mesmas contas, giradas) e a câmera do Three.js igual a ela.
- Etapa 2 (a Toca de pedra e luz, 23/12):
  - `js/toca3d.js`: o palco lido do mapa (a área "Toca da Cuca"): o chão, as pedras (3 passadas: a de sempre e as duas da
    janela), o cubo da sombra do fogo, o abaixar das pedras girando (`rockThin`) e o fundo escuro fora do mapa. Também:
    o que entra no 3D (pedras, objetos e o chão grosso até `NEAR`, 30 m da Toca: o que a câmera alcança no PC largo de
    longe; o que o 2.5D redesenha a cada quadro, como o Véu, fica de fora, no aviso), quem ganha as janelas nas pedras (`pickWindows`:
    quem alguma coisa cobre, o herói antes, depois os mais perto dele) e a ordem de desenho (`ORDER`: pedras e bonecos antes do chão, para o chão
    não ser pintado onde já tem pedra).
  - `js/chao3d.js`: o chão do 2.5D pintado visto de cima (`floorMatrix` desfaz a matriz do chão do 2.5D; aos poucos, em
    blocos de 256 px; só onde há chão), subindo para a placa em faixas de 256 linhas (`floorUploadSteps`: a textura é
    reservada vazia e cada faixa sobe da tela; os mipmaps no fim) e a máscara das sombras do sol.
  - `js/rocha3d.js`: a pedra 3D com a mesma forma e os mesmos tons da pedra do 2.5D.
  - `js/luz3d.js`: a luz do fogo e o escuro do 2.5D, os mesmos em todo material (e as sombras dos bonecos por bolas).
  - `js/quadro3d.js`: os quadros de pé pintados pelo 2.5D (a Cuca, os bichos) e as telas únicas: a dos objetos parados
    (`StaticBoards`: estantes, barris, caixote, caldeirão e cogumelos em 2 chamadas; o que um deles tem abaixo do pé,
    como as pedras da frente da fogueira, fica deitado no chão: `ground`; girando a câmera, a pintura é reaproveitada
    por uns quadros: `hold`; quem entra nela é decidido em `atlasPick`: com a câmera nova, só os até meia tela fora da
    tela; andando, quem já está fica, para não repintar na beirada; cada um pinta 1 ponto além do lugar dele, para as
    emendas não deixarem linha) e a das camadas que mudam todo quadro (`always`: o fogo, as bolhas, os brilhos e o
    efeito de subir de nível e de beber, atrás e na frente do boneco). Só o que é 90% cheio ou mais esconde o que está
    atrás (`MIDDLE`); o macio (a fumaça, a beirada, o que está aberto pela janela) mistura depois dos bichos, ou antes
    (`under`), quando está atrás de um que some ou aparece. Cada camada sobe só a caixa do que pinta
    (`paintBounds`: a pintura roda numa tela de mentira que anota onde pintaria). O efeito de nível vai em três
    (`fxParts`): a frente, o alto de trás e uma faixa de baixo deitada a 2 cm do chão (`FX_FLOOR`: atrás do pé mesmo no
    meio do passo, e sem entrar no chão; um quadro pode ir inclinado, com o empurrão `[embaixo, em cima]`).
  - `js/bolas3d.js`: as bolas das sombras dos bonecos pelo fogo (as mesmas da sombra deles no 2.5D; quem ganha sombra
    quando o fogo não dá para todos: `pickShadowGroups`, o herói primeiro, depois quem está na tela). A da chefe é do
    tamanho dela, e quem sai da tela continua fazendo sombra enquanto está na luz do fogo.
  - `js/qualidade3d.js`: os níveis (`?q3d=alta|media|baixa`) e a descida automática.
- Etapa 3 (a Cuca em 3D, 23 a 29/12): o desenho 2.5D dela (`cuca.js`, sem mudar nada) é gravado a cada quadro e vira uma
  malha 3D só.
  - `js/gravacao3d.js`: a gravação (`captureCreature`). O desenho roda inteiro com uma câmera que guarda o ponto 3D de
    cada ponto da tela e um canvas de mentira; cada coisa pintada vira uma peça (volume, braço, pelo, polígono, elipse,
    risco, risco com contorno, brilho), com o volume dono dela, e `seq` guarda a ordem da pintura. Os detalhes vêm do
    ângulo e do zoom da câmera do jogo (de longe o 2.5D pinta menos coisas, e nenhum risco com menos de 1 pixel); a mão da
    colher, da câmera de sempre. A ordem das partes (a saia, o braço de lá, o tronco, a
    colher, a cabeça) é a conta do 2.5D feita da câmera que grava: enquanto grava, o `PD.creatures.byDepth` é trocado por
    ela. `paintOrder` faz mais dois acertos: as notas da cantiga que passam atrás dela vão antes do corpo (em qualquer
    câmera: a única diferença de propósito do 2.5D, que as pinta por cima, apagadas) e, girando, com a colher na mão do
    outro lado, os dois braços trocam de lugar. O que o desenho pinta de um jeito que ela não sabe guardar conta em
    `frame.miss`, e a Cuca volta para o quadro do 2.5D em vez de perder o pedaço calada.
  - `js/bicho3d.js`: a malha (`Bicho3D`), montada na ordem da pintura, cada peça com o contorno dela antes. O volume vira
    casco 3D (guardado e encaixado de novo enquanto a forma não muda; o pequeno e redondo, um elipsoide), o braço e a
    colher viram tubos, e o detalhe vai até a casca do volume dele pela linha de visão (o lugar na tela é o do 2.5D; fora
    do volume, para na beirada, onde o 2.5D recorta). O que fica dentro da boca do caldeirão vai para uma fatia fina na
    frente do quadro dele (`pullInside`: só na profundidade, na mesma ordem). A luz da tampa de um volume aberto em cima (a
    saia) vai por igual na altura toda (`LID_LIGHT`): sem isso o meio dela escurecia como uma cúpula.
  - `js/pintura3d.js`: os dois materiais da malha (um programa só). A passada da cor confere a fundura com o resto do mundo
    e não escreve a dela: dentro da Cuca, quem o 2.5D pinta depois fica por cima. Logo depois, a passada do fundo escreve
    a fundura de verdade, para o que é desenhado depois dela. O contorno é uma cópia da peça, alargada na tela. Sumindo ou
    aparecendo (`uFade`), o miolo dessa cópia some primeiro, para não escurecer a cor de cima.
  - No `js/view3d.js`: `_updateBichos` (grava e monta cada uma, da mais longe para a mais perto; `_behind` diz se alguma está
    sumindo e se há uma luz atrás dela), `_faceSmoke` (a fumaça de virar chefe, metade atrás e metade na frente da câmera de
    agora), `_nearProp` (o caldeirão mais perto da chefe) e `wearing` (o boneco parado que troca de arma é montado de novo).
  - `js/casco3d.js`: o casco convexo de uma nuvem de pontos (`hullTris`), para os volumes da Cuca e as peças do Birim. São os
    mesmos triângulos do `ConvexHull` do three, na mesma ordem, umas 5 vezes mais rápido e sem deixar lixo.
  - `?cuca=cartaz` volta à Cuca em quadro (para comparar). Se a gravação der erro, ou não entender alguma coisa do desenho,
    aquela Cuca volta sozinha para o quadro (e o console avisa uma vez).
- Ligar a regra literal do escuro do 2.5D: `?escuro=igual`. Os números do 3D no jogo: `PD.view.stats3d()` (chamadas,
  triângulos, programas, memória das texturas, nível, tempos).
- O preparo: na caverna, os desenhos compilam sem travar; com o herói a 15 m da Toca, o resto é feito em pedaços de até
  ~6 ms por quadro (os blocos do chão e o boneco aos poucos). O pesado espera o herói parado (ou a 3 m da porta), um
  quadro sim, um não: as faixas do chão subindo para a placa, o escuro, o chão dos avisos, um desenho escondido de cada
  material (depois de compilar e das subidas, para a placa preparar tudo antes da entrada) e, na porta, a tela dos
  objetos já pintada. A ordem da lista e a regra de cada quadro ficam em `js/preparo3d.js` (`prepList` e `prepRun`, sem
  three.js, com teste próprio): um tipo de passo que passa de 20 ms duas vezes vira pesado também (uma vez só pode ser
  acaso; não conta o passo que cria algo novo, `fresh`: o 1º bloco de cada pedaço do chão cria a tela dele, e a
  montagem de um boneco novo cria o boneco — o custo é de cada pedaço e de cada boneco, não do tipo); o chão grosso e a
  montagem do boneco são pesados até um passo deles caber em 20 ms; só os do mesmo tipo esperam. Até acabar, aparece o
  2.5D ("Teste 3D: preparando…"); quem entra andando direto paga o pesado na porta ou dentro, com o "preparando…" (~1,2 s
  na simulação de um celular a 30 quadros por segundo). O 1º bloco do chão fino roda com o herói andando: no celular
  lento imitado, um quadro de ~24 ms ao chegar perto.
- A Cuca antes da porta (26/12): a 1ª vez que ela é gravada e montada custa várias vezes o normal (o navegador só compila o
  código depois de ele rodar bastante, e uma Cuca nova faz todos os cascos de uma vez), e isso caía na chegada da chefe.
  Nas horas vagas do preparo (`idle`, em `prepRun`), a `CucaWarmup` grava e monta uma Cuca de mentira em 76 pedaços
  pequenos, nas poses da luta (`CUCA_ROUNDS`), e depois a de verdade. Quem entra andando direto monta a de verdade no fim
  do preparo, um pedaço por quadro.
- Os cortes de 26/12, sem mudar um ponto da imagem: as passadas da janela das pedras só desenham as que estão abrindo
  (`openingGeometry`), a sombra do fogo só é conferida onde ele chega, os objetos parados só sobem para a placa quando
  mudam, girando só é pintado quem está na tela (`skip`), o reflexo da lua só é calculado com água na tela
  (`waterOnScreen`), e o encaixe das peças do Birim que não tem como servir nem é tentado (`apart`).
- `*.d.ts`: só os tipos, para os testes em TypeScript.
- Fora daqui: `src/client/novo/teste3d.ts` (liga/desliga e carrega), `src/client/novo/arte3d.ts` (o pedaço que o
  navegador baixa só com o teste ligado) e a ligação no `engine.ts` (`enter()` e `createView`).

## A página de comparação (29/12)
`pagina/`: a página só do dono com o 2.5D e o 3D lado a lado, a luta jogável e o botão que mede os quadros por segundo no
aparelho de quem abriu. O jogo inteiro roda dentro do navegador, sem servidor e sem instalar nada; dá para mostrar assim
qualquer pedaço do jogo por um link. Nada daqui entra no jogo, e os testes do projeto não conferem esta pasta: se o
servidor mudar, é ao montar de novo que aparece.
- `monta.mjs <pasta fora do projeto>`: monta tudo (o jogo com caminhos relativos, o servidor de bolso e a página).
- `serve.mjs <pasta>`: mostra a página montada com as mesmas travas do claude.ai (tipo de arquivo que ele não conhece dá
  415; por isso os mapas vão como `.tmj.json`). `prova.cjs`: prova os botões e a medida com um jogo de mentira.
  `fotos.cjs <pasta> <cena>`: refaz as fotos (o jogo parado no mesmo instante nas duas versões).
- `servidor.ts`: o servidor de bolso: o mesmo mundo, as mesmas regras e os mesmos dados do servidor de verdade (`Realm`,
  `Session`, `Tuning`) num trabalhador do navegador, com os personagens só na memória; `no/` troca os módulos do Node.
- `bolso.js`: entra antes do jogo na página dele: o `WebSocket` de mentira, os caminhos relativos, a entrada automática, a
  luta sozinha e a medida. `pagina.html`: a página.
- A medida fica guardada na página (gavetas `medidas` e `erros`), e o chat lê.

## Testes
- `tests/teste3d-camera.test.ts`: a câmera 3D cai no mesmo pixel da do 2.5D (girada ou não), o clique girado volta ao
  mesmo ponto, o encaixe das peças e o casco fechado.
- `tests/teste3d-ligar.test.ts`: a chave no endereço (`?3d`, `#3D`, `?3d#fps`...) e a escolha guardada no navegador.
- `tests/teste3d-rosto.test.ts`: os olhos e as sobrancelhas do Birim 3D ficam na frente da pele (o modelo de verdade),
  também quando o casco da cabeça troca de detalhe.
- `tests/teste3d-encaixe.test.ts`: só avisa (fica "pulado" com a lista) se sumir do 2.5D, ou da ligação no
  `engine.ts`, algo que o 3D usa (também a lista dos objetos do mundo e a linha da matriz do chão do `iso.js`).
- Etapa 2: `tests/teste3d-pedra.test.ts` (a pedra 3D é a do 2.5D), `teste3d-luz` (a luz e o escuro, o tom de dia e de
  noite), `teste3d-qualidade` (a descida automática), `teste3d-toca` (a área do mapa, o abaixar das pedras, as janelas,
  os objetos de perto e a ordem de desenho), `teste3d-bolas` (as bolas das sombras e quem ganha sombra),
  `teste3d-quadro` (a arrumação e o tamanho da tela dos objetos, quem entra nela, a borda de 1 ponto, as faixas do
  efeito de nível, a de baixo deitada no chão, e a caixa do que cada camada pinta), `teste3d-figura` (o detalhe do
  Birim pelo zoom e a montagem aos poucos, que sempre termina), `teste3d-chao` (a matriz que desfaz a do chão do 2.5D:
  com a câmera de hoje copiada, falha; com o `iso.js` de verdade, só avisa; e a marca do 1º bloco de cada pedaço) e
  `teste3d-preparo` (a ordem da lista e a regra de cada quadro do preparo, com um relógio de mentira).
- Etapa 3: `tests/teste3d-cuca-igual.test.ts` (**a prova**: o 2.5D e a malha pintados numa tela de pontos e comparados ponto
  a ponto, em todas as poses, de todos os lados, girada e na luta inteira), `teste3d-cuca-gravacao` (a gravação entende o
  desenho inteiro, a ordem da pintura, os braços e as notas com a câmera girada, nada da Cuca nem do 2.5D muda),
  `teste3d-cuca` (a malha: os cascos, os detalhes na casca, o contorno, o caldeirão, a chefe, o clarão, o sumir),
  `teste3d-cuca-luz` (o tom de cada ponto contra o do 2.5D, a tampa da saia, a conta do sumiço), `teste3d-cuca-cores` (as
  cores que chegam na placa e o que sobe a cada quadro), `teste3d-cuca-ligacao` (no `view3d.js` de verdade: a ordem em que
  tudo é pintado, a fumaça, as luzes, duas Cucas, o caldeirão da chefe), `teste3d-vista` (o herói parado que troca de arma,
  a sombra do fogo e a poeira do pé), `teste3d-quadro-placa` (os quadros: em que passada cai cada ponto e o que sobe para a placa),
  `teste3d-cuca-leve` (o desempenho: nada vaza de um quadro para o outro e um quadro cria pouca memória),
  `teste3d-cuca-porta` (a Cuca aquecida e montada antes da porta, com o `view3d.js` de verdade; e a volta ao quadro quando a
  gravação não entende o desenho) e `teste3d-casco` (o casco rápido é igual ao do three, ponto por ponto). As ferramentas
  dos testes da Cuca ficam em `teste3d-cuca-helpers.ts`.
- Se o mapa da Toca ou um desenho do 2.5D que o 3D usa mudar, os testes que dependem dele ficam "pulados" com o aviso
  "PEDIDO PARA [arte]": o check das outras frentes continua passando, e a [arte] acerta o 3D depois. As regras da
  própria [arte] não ficam puladas (pedras inventadas no abaixar; o alcance num mapa de mentira do tamanho do da
  caverna; a regra do `live` num desenho de mentira; a pedra comparada enquanto o 2.5D desenhar as pedras inventadas
  como na impressão `ROCK_2D`: a impressão é do desenho, não do texto do arquivo). No vitest 5 os
  avisos só aparecem com `npx vitest run tests/teste3d- --silent=false`.
