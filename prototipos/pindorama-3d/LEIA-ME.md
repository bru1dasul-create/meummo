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
  boneco é montado aos poucos (`update` com prazo: o que não coube fica para o quadro seguinte).
- `js/camera3d.js`: a câmera do 2.5D com giro (as mesmas contas, giradas) e a câmera do Three.js igual a ela.
- Etapa 2 (a Toca de pedra e luz, 23/12):
  - `js/toca3d.js`: o palco lido do mapa (a área "Toca da Cuca"): o chão, as pedras (3 passadas: a de sempre e as duas da
    janela), o cubo da sombra do fogo, o abaixar das pedras girando (`rockThin`) e o fundo escuro fora do mapa. Também:
    o que entra no 3D (pedras e objetos até `NEAR`, 20 m da porta), quem ganha as janelas nas pedras (`pickWindows`:
    quem alguma coisa cobre, o herói antes, depois os mais perto dele) e a ordem de desenho (`ORDER`: pedras e bonecos antes do chão, para o chão
    não ser pintado onde já tem pedra).
  - `js/chao3d.js`: o chão do 2.5D pintado visto de cima (aos poucos, em blocos de 256 px; só onde há chão) e a máscara
    das sombras do sol.
  - `js/rocha3d.js`: a pedra 3D com a mesma forma e os mesmos tons da pedra do 2.5D.
  - `js/luz3d.js`: a luz do fogo e o escuro do 2.5D, os mesmos em todo material (e as sombras dos bonecos por bolas).
  - `js/quadro3d.js`: os quadros de pé pintados pelo 2.5D (a Cuca, os bichos) e as telas únicas: a dos objetos parados
    (`StaticBoards`: estantes, barris, caixote, caldeirão e cogumelos em 2 chamadas; girando a câmera, a pintura é
    reaproveitada por uns quadros: `hold`) e a das camadas que mudam todo quadro (`always`: o fogo, as bolhas, os
    brilhos e o efeito de subir de nível e de beber, atrás e na frente do boneco).
  - `js/bolas3d.js`: as bolas das sombras dos bonecos pelo fogo (as mesmas da sombra deles no 2.5D; quem ganha sombra
    quando o fogo não dá para todos: `pickShadowGroups`, o herói primeiro).
  - `js/qualidade3d.js`: os níveis (`?q3d=alta|media|baixa`) e a descida automática.
- Ligar a regra literal do escuro do 2.5D: `?escuro=igual`. Os números do 3D no jogo: `PD.view.stats3d()` (chamadas,
  triângulos, programas, memória das texturas, nível, tempos).
- O preparo: na caverna, os desenhos compilam sem travar; com o herói a 15 m da Toca, o resto é feito em pedaços de até
  ~6 ms por quadro (os blocos do chão, cada pedaço subindo para a placa num quadro só dele, o boneco aos poucos, o escuro,
  o chão dos avisos e um desenho escondido de cada material, para a placa preparar tudo antes da entrada). Até acabar,
  aparece o 2.5D ("Teste 3D: preparando…").
- `*.d.ts`: só os tipos, para os testes em TypeScript.
- Fora daqui: `src/client/novo/teste3d.ts` (liga/desliga e carrega), `src/client/novo/arte3d.ts` (o pedaço que o
  navegador baixa só com o teste ligado) e a ligação no `engine.ts` (`enter()` e `createView`).

## Testes
- `tests/teste3d-camera.test.ts`: a câmera 3D cai no mesmo pixel da do 2.5D (girada ou não), o clique girado volta ao
  mesmo ponto, o encaixe das peças e o casco fechado.
- `tests/teste3d-ligar.test.ts`: a chave no endereço (`?3d`, `#3D`, `?3d#fps`...) e a escolha guardada no navegador.
- `tests/teste3d-rosto.test.ts`: os olhos e as sobrancelhas do Birim 3D ficam na frente da pele (o modelo de verdade).
- `tests/teste3d-encaixe.test.ts`: só avisa (fica "pulado" com a lista) se sumir do 2.5D, ou da ligação no
  `engine.ts`, algo que o 3D usa.
- Etapa 2: `tests/teste3d-pedra.test.ts` (a pedra 3D é a do 2.5D), `teste3d-luz` (a luz e o escuro, o tom de dia e de
  noite), `teste3d-qualidade` (a descida automática), `teste3d-toca` (a área do mapa, o abaixar das pedras, as janelas,
  os objetos de perto e a ordem de desenho), `teste3d-bolas` (as bolas das sombras e quem ganha sombra),
  `teste3d-quadro` (a arrumação e o tamanho da tela dos objetos) e `teste3d-figura` (o detalhe do Birim pelo zoom e a
  montagem aos poucos).
- Se o mapa da Toca ou um desenho do 2.5D que o 3D usa mudar, os testes que dependem dele ficam "pulados" com o aviso
  "PEDIDO PARA [arte]": o check das outras frentes continua passando, e a [arte] acerta o 3D depois.
