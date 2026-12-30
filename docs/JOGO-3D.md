# O jogo novo em 3D: rascunho e plano

> O dono escolheu em 30/12: **"Jogo novo em 3D"** (a resposta da Parada 3 do teste 3D). O combinado: primeiro só o
> plano, com custo, risco e tempo; nada do jogo de verdade antes do "pode". Este arquivo é o plano. Para o plano não ser
> chute, a [arte] fez no mesmo dia um rascunho para andar, em `prototipos/jogo-3d/` (não entra no jogo), e três revisores
> atacaram o plano, a página e o visual. O que eles acharam já está corrigido aqui.

## O que é "jogo novo" (como a [arte] entendeu; o dono corrige se não for isso)
- **Muda:** o desenho, a câmera (atrás do herói, girando) e os controles.
- **Fica:** o servidor, as regras, os bichos, os itens, as missões, o painel do administrador e as janelas (mochila,
  habilidades, conversa). É o mesmo universo: Capão, Budega, Curupira, Cuca.
- **Endereço próprio** (`/3d`), no mesmo servidor, com personagens salvos à parte: nada do que já existe pode se perder.
- **O 2.5D continua no ar, congelado:** só conserto de defeito.

## O que o rascunho mostrou (30/12)
| O quê | Situação | Como sei |
|---|---|---|
| A arte sai sem artista e sem pagar | **Provado para um herói, um chefe e uma rua.** Birim, Cuca com caldeirão, 7 casas e a mata, do zero, por código (Blender em Python e three.js). O traço ainda é pouco: na rua vista do alto, uns 35% do da arte aprovada (menos na mata e à noite) | fotos na página; quatro ajudantes, de 18 a 21 min cada um |
| O mapa de hoje serve | **Provado neste pedaço.** A rua e o parque são lidos do `capao.tmj`, sem mudar nada nele | o rascunho monta sozinho 60 × 40 m, 7% do Capão |
| O servidor de hoje serve | **Provado numa cópia, com bonecos simples:** entrou, andou, atirou, derrubou 5 quatis, juntou ouro, subiu de nível e abriu a mochila | 77 linhas novas no cliente; os 512 testes que não tocam em desenho passaram |
| Roda no celular do dono | **Falta.** É a primeira trava | a página mede sozinha |

**O que ninguém provou ainda:** apanhar, desviar, desmaiar, conversar com NPC, missões e loja no 3D; bicho andando de
quadrado em quadrado visto de trás (pode parecer duro); iPhone; e se é gostoso de jogar.

## O que está em aprovação agora: três etapas, e uma parada grande
| Etapa | O que dá para jogar no fim | Tempo meu | Parada |
|---|---|---|---|
| **0. Rascunho e medida** | Andar sozinho na rua e no parque, com a Cuca na clareira | feito em 30/12 | O celular do dono faz **30 quadros por segundo ou mais, com 10 pessoas em volta, na qualidade média ou melhor, depois de 10 minutos**? Se não: uma tentativa de aliviar; se não der de novo, fica o 2.5D |
| **1. Andar com os outros** | Entrar com nome e senha, ver os outros andando, conversar, dia e noite junto com o servidor, os sons de hoje e o controle refeito para o dedo | 4 a 7 h | Andar e girar a câmera no celular é gostoso? Se não: refaço o controle uma vez |
| **2. Os primeiros 15 minutos** | O Curupira acorda o herói (missão `o_despertar`), a Xiovanna recebe na Budega, ele acalma os saguis (`saguis_encantados`) e escolhe a classe. Sagui e quati; estilingue e arco, esquiva, apanhar, desmaiar, ouro, itens e nível | 6 a 9 h | **Parada grande:** o dono (e quem ele chamar) joga os dois. Se o 3D não for claramente melhor, fica o 2.5D |

- **Total em aprovação: 10 a 16 h minhas**, de 6 a 10 dias no ritmo de dezembro. A medida do celular se repete no fim de
  cada etapa.
- **De onde vêm os tempos:** as três etapas do teste 3D levaram 1,6 h, 6,7 h e 12,7 h de trabalho do chat, com as
  revisões (21 h em 13 dias). Etapa que passar de uma vez e meia o previsto para, e o dono decide de novo.
- **Por que a etapa 2 é essa e não "três bichos":** no pedaço do rascunho não mora bicho nenhum. Os saguis ficam logo ao
  norte da clareira (y 6 a 24), as jararacas a partir de y 92 e os quatis a partir de y 112; e a classe só abre depois da
  missão da Xiovanna. Então o pedaço cresce para o norte e a cópia 3D do mapa ganha uma área de quatis perto do parque.

### Depois, só se a parada grande for "sim" (sem prazo prometido; o palpite de hoje é 15 a 25 h)
1. A Budega por dentro, a mochila com o boneco e o equipamento no corpo (8 dos 10: o Gorro do Saci e a Faca de Sucata não
   se conseguem no mundo novo).
2. O resto do Capão, carregado em pedaços (o mapa inteiro nesta nitidez pede uns 280 MB de chão; o teto é 128 MB), com
   jararaca, tatu-bola, marimbondos, os outros saguis e o filhote de boitatá.
3. A Caverna Sagrada e a luta com a Cuca. Hoje só se chega lá pelo Guarapiranga; no 3D, uma passagem direta do Capão.
4. O endereço principal e o servidor na internet.

### O que o jogo de hoje já tem, e quando entra no 3D
| Entra na etapa 1 | Entra na etapa 2 | Fica para depois |
|---|---|---|
| conta e senha, andar, ver os outros, conversa, dia e noite, sons e música, qualidade que desce sozinha | luta, esquiva, avisos de golpe no chão, vida e desmaio, ouro e itens no chão, nível, conversa com NPC, missões, escolha da classe, mochila (a janela de hoje, com um boneco simples), mapa girando com a câmera, retrato | loja por dentro da Budega, equipamento no corpo, chuva, Joaquim e capivaras, os outros 6 bichos, caverna, Guarapiranga |

## As decisões do dono (e o que muda se for "não")
1. **Começar e ir até a etapa 2, parando para jogar.** Se não: fica o 2.5D, e volto para a lista dele.
2. **Todo mundo começa do zero no 3D.** Se não: trazer os personagens de hoje, com mais trabalho e o risco de estragar
   quem já joga. Dá para fazer no fim, com calma.
3. **O jogo de hoje congela:** as novidades dele e dos outros dois chats param (mundo aberto sem carregamento, vestir o
   Guarapiranga, o Boitatá). Se não: dois jogos crescendo juntos, que é o excesso de escopo que já derrubou as tentativas
   anteriores.
4. **No 3D, a [arte] cuida também do cenário e dos controles** (hoje do [mundo] e da [estrutura]; em 17/12 o dono já fez
   isso, só para o teste). Se não: cada etapa passa por três chats, e demora mais.
5. **Enquanto isso, chamar uns 3 amigos para o jogo de hoje**, pelo PC do dono, com um túnel grátis. É a forma mais barata
   de saber se as pessoas voltam. Antes, a [estrutura] põe senha no painel do administrador (pelo túnel, todo visitante
   chega como se fosse do próprio computador). Se não: só vamos saber isso depois de gastar com o 3D.

## Quanto custa
- **Ferramenta e arte: R$ 0.** three.js e Blender são grátis; nada de pacote nem artista.
- **Uso do Claude (o custo de verdade):** de metade a três quartos do que o teste 3D gastou, estimado pelo tempo. O teste
  gastou 26,1 milhões de tokens só nos ajudantes; o rascunho, 1,9 milhão para fazer as peças, mais as revisões.
- **Servidor na internet: nada agora.** Quando chegar a hora, de R$ 30 a R$ 50 por mês, o que come quase todo o orçamento
  combinado (R$ 50). Preços de site de comparação, para conferir no site oficial antes de contratar: Locaweb
  [1 GB, R$ 29,90](https://www.whtop.com/pt/plans/locaweb.com.br/82699) e
  [2 GB, R$ 39,90](https://www.whtop.com/pt/plans/locaweb.com.br/82700). Também precisa de domínio, HTTPS, senha no
  painel, expulsar jogador e registro de erros. O 2.5D teria o mesmo custo.
- **Opcional, não recomendado agora:** um gerador de modelos por IA (Tripo, uns R$ 7 por personagem animado). A qualidade
  não foi testada, precisa de conta e cartão, e manda as nossas imagens para fora.

## Os riscos, do maior para o menor
1. **Ninguém jogar.** É o maior risco de qualquer MMO, e o 3D não resolve: um visual novo não traz jogador sozinho. Dá para
   testar já, com o jogo de hoje (decisão 5).
2. **O celular não aguentar.** Medida antes de tudo, e de novo no fim de cada etapa: os bichos, os efeitos e as outras
   pessoas pesam mais que o rascunho.
3. **Escopo.** Refazer o visual de 8 bichos, do Curupira, da Xiovanna, do Joaquim, das capivaras, de 8 equipamentos e de 3
   mapas. Por isso só as etapas 1 e 2 estão em aprovação.
4. **O controle no celular.** Hoje tocar na metade direita faz andar; no 3D ela gira a câmera. Refeito e testado no dedo já
   na etapa 1.
5. **A luta vista de trás.** Os monstros andam de quadrado em quadrado no servidor; de perto e girando pode parecer duro. Só
   dá para saber na etapa 2.
6. **iPhone.** O Safari fecha a página quando falta memória. Teto de 128 MB de texturas e reabrir mais leve; sem um iPhone
   para testar, fica sem confirmação.

## Recomendação da [arte]
**Começar, mas só até a luta**, com três travas: o celular passa na medida; o 2.5D fica congelado; e amigos testam o jogo de
hoje enquanto isso. Em 29/12 a recomendação era ficar no 2.5D, porque cada bicho em 3D custava caro: a etapa da Cuca no teste
levou 12,7 h, por copiar a pintura do 2.5D. Do zero para o 3D, a primeira versão dela levou 21 min; com os movimentos que
faltam (apanhar, desmaiar, levantar, arremessar), a caverna, a luta e as revisões, a estimativa é de 4 a 6 h. É bem menos,
mas é estimativa. **O que não mudou:** o 3D deixa girar a câmera e dá mais presença, e ainda perde no traço para a arte que o
dono aprovou.

## Quem faz o quê
**PEDIDO PARA [estrutura]** (só depois do "pode" do dono; os itens 1 e 2 foram provados na cópia de 30/12; o 3, não):
1. `engine.ts`: receber o desenho (a `view`) e a pasta de mapas por parâmetro (7 linhas novas e 6 mudadas na cópia); uma
   função de onde o ponto da tela cai no chão, que cada desenho responde.
2. `server.ts` e `paths.ts`: um segundo `Realm` no mesmo processo (`/ws3d`, `maps-3d`, `meummo-3d.db`: 23 linhas novas e
   12 mudadas). Sem mudar `PROTOCOL_VERSION` nem `MIGRATIONS`. **Nunca pôr mapa 3D em `maps-iso`:** num teste ele virou o
   mapa inicial de todo mundo.
3. O painel do administrador ver quem está no 3D; NPCs e missões do 3D em arquivos próprios (copiar os de hoje quebrou 8
   testes); e gente e bicho aparecendo de mais longe só nessa sala (hoje, 20 × 16 m), medindo o servidor.
4. Se o dono quiser os amigos no jogo de hoje: senha no painel do administrador e o endereço verdadeiro de cada jogador
   (`docs/ESTRUTURA.md`, "túnel"), antes de abrir o túnel.

**PEDIDO PARA [mundo]** (na etapa 2): uma cópia do Capão para o 3D (`maps-3d`), com uma área de quatis perto do parque;
mais tarde, a passagem direta para a caverna.

## Para os chats: a parte técnica
- **Rascunho:** `prototipos/jogo-3d/` (leia o `LEIA-ME.md` de lá: como abrir, fotografar, medir e montar a página).
- **A página para o dono andar e medir** ("Rascunho do jogo em 3D", só o dono abre):
  https://claude.ai/artifact/KGeNxMchn4r1wzW6mcAdw7. O que ela guarda se lê com `db_list` (slug
  `93f3b011-49f6-4fae-8f5a-f958c26bae2a`): `medidas` (`parte`: `sozinho`, `completa`, `minuto`, `lento`), `visitas` (até onde
  a página abriu) e `erros`. Vale o `fpsComGente` da `completa`, com a `qualidade`, e o `minuto` 10.
- **Motor de desenho:** three.js 0.187, o que o projeto já tem, em WebGL 2. PlayCanvas é o plano B. Unity, Godot e Unreal
  ficaram fora: pesados ou instáveis no navegador do celular.
- **Conta por quadro (teto):** 150 chamadas de desenho, 150 mil triângulos com 10 pessoas perto, nitidez até 1,5, texturas
  até 128 MB, 10 MB para começar a andar. O rascunho: 51 a 73 chamadas e 82 a 120 mil triângulos sozinho; com 10 pessoas,
  até 88 e 218 mil (**passa do teto**: falta um boneco mais simples para quem está longe); 44 MB de imagens na placa, sem
  crescer ao trocar a hora; 1,6 MB para baixar.
- **Um boneco = uma malha, um material, uma textura** (5,6 mil triângulos o herói; 6,5 mil a Cuca). O equipamento entra
  na mesma malha ao vestir. O arco vai nas costas e só vem para a mão no tiro, como no 2.5D.
- **Chão:** pintado pelo próprio desenho do 2.5D e guardado pronto em imagem (o celular não pinta).
- **Câmera e parede:** a casa que tapa o herói (ou que fica debaixo da câmera) abre rente ao chão; a árvore entre a câmera
  e ele vira um toco; o que está a menos de 4 m da câmera some. Pontilhado e casa cortada no meio pareciam defeito.
- **O servidor é plano:** sem altura, monstros de quadrado em quadrado, colisão só em retângulo, e gente e bicho aparecem a
  20 × 16 m. A névoa quase não esconde esse limite (até 1% na rua, de 4% a 10% na mata, 25% à noite): quem chega tem de
  aparecer aos poucos.
- **A medida:** qualidade que desce sozinha engana de dois jeitos. Tela de 60 Hz dá 30 certinhos tanto no aparelho travado
  pela bateria quanto no que leva de 17 a 33 ms por quadro; só vale como "travado" quem já dava 30 na qualidade mais alta.
  E 12 s com o aparelho frio não bastam: vale o minuto 10.
- **O que o 2.5D ainda empresta:** o retrato do herói e o boneco da mochila; no 3D precisam de versão própria.
- **Ponto atrás da câmera:** quem responde "onde isso está na tela" tem de dizer "fora", senão barra de vida e efeito
  aparecem espelhados. Os efeitos da luta do 2.5D são pintados por cima de tudo, inclusive das paredes: no 3D, refazer.
