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
- `js/view3d.js`: a `PD.View3D`, que herda a view do 2.5D e troca só a pintura. Na câmera de sempre, a Toca é a
  pintura do 2.5D e o boneco 3D de cada jogador é copiado no lugar do desenho dele; girando, tudo em 3D (a Toca ainda
  em blocos na etapa 1) e o vulto de quem fica atrás de um bloco.
- `js/figura3d.js`: o boneco 3D. Cada peça do pintor do 2.5D (bolas com centro em 3D) vira um casco; a cada quadro o
  casco só é encaixado (giro e posição). O boné, os óculos e os olhos do Birim são peças à parte (`HeadExtras3D`).
- `js/camera3d.js`: a câmera do 2.5D com giro (as mesmas contas, giradas) e a câmera do Three.js igual a ela.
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
