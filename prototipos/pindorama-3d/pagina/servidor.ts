// O servidor do jogo dentro do navegador (um trabalhador separado, para não pesar no quadro do jogo): o mesmo mundo, as
// mesmas regras e os mesmos dados do servidor de verdade; só o arquivo dos personagens fica na memória. Serve para jogar
// a luta da Toca pela página, sem instalar nada.
import type { CharacterData, LoginResult, SavedCharacter } from '#src/server/accounts';
import { checkClasses, loadClassDefs } from '#src/server/classes';
import { DayNightClock } from '#src/server/dayNight';
import { LoginGuard } from '#src/server/login-guard';
import { loadPetDefs } from '#src/server/pets';
import { Realm } from '#src/server/realm';
import { checkRecipes, loadRecipeDefs } from '#src/server/recipes';
import { Session, type Lobby } from '#src/server/session';
import { Tuning } from '#src/server/tuning';
import type { Player, World } from '#src/server/world';
import { TICK_MS } from '#src/shared/constants';
import { DOWN } from '#src/shared/dir';
import { lookFromName } from '#src/shared/look';
import { GameMap, type TiledMap } from '#src/shared/map';
import { nameKey } from '#src/shared/names';
import { PacedClock } from '#src/shared/pace';

/** A cena: onde o herói nasce, a hora, a vida da Cuca e se ele é curado sozinho (para ninguém ir parar na vila). */
type Scene = { x: number; y: number; noite: boolean; vidaCuca?: number; cura: boolean; foto?: boolean };
type In =
  | { k: 'ligar'; mapas: Record<string, string>; cena: Scene }
  | { k: 'abrir' | 'fechar'; id: number }
  | { k: 'msg'; id: number; d: string }
  | { k: 'hora'; noite: boolean }
  | { k: 'pausa'; parado: boolean }
  | { k: 'lugar'; x: number; y: number };
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
/** O erro em texto (no Safari e no Firefox o stack vem sem o motivo: aí ele vai antes). */
const why = (e: unknown) => {
  const { message, stack = '' } = e instanceof Error ? e : new Error(String(e));
  return stack.includes(message) ? stack : `${message}\n${stack}`;
};

/** Os personagens, só na memória. Quem entra já é um Caçador da Floresta de nível 10, com o Arco de Bambu, na Toca. */
class Memory {
  private readonly rows = new Map<number, SavedCharacter & { key: string }>();
  constructor(private readonly scene: Scene) {}
  async login(name: string, _password: string): Promise<LoginResult> {
    const key = nameKey(name);
    for (const r of this.rows.values()) if (r.key === key) return { ok: true, id: r.id, created: false };
    const id = this.rows.size + 1;
    this.rows.set(id, {
      id,
      key,
      name,
      level: 10,
      xp: 0,
      hp: null,
      zone: 'caverna',
      x: this.scene.x,
      y: this.scene.y,
      dir: DOWN,
      look: lookFromName(name),
      inventory: {
        slots: [
          { item: 'agua_coco', n: 5 },
          { item: 'garrafada', n: 5 },
        ],
        equipped: { weapon: 'arco_bambu' },
        gold: 0,
      },
      hero: { class: 'cacador', skills: { chuva_de_flechas: 2, flecha_ancestral: 2 } },
      attributes: { vitalidade: 12, destreza: 15 },
    });
    return { ok: true, id, created: false };
  }
  load(id: number): SavedCharacter | null {
    return this.rows.get(id) ?? null;
  }
  save(list: { id: number; data: CharacterData }[]): void {
    for (const { id, data } of list) Object.assign(this.rows.get(id) ?? {}, data);
  }
}

let realm: Realm | null = null;
let lobby: Lobby;
let dayNight: DayNightClock;
const sessions = new Map<number, Session>();

let scene: Scene;
/** Parado (as fotos lado a lado): o relógio do mundo não anda e nenhum tique roda. */
let held: number | null = null;
let skew = 0;
const now = () => held ?? performance.now() - skew;
/** Enche a vida do herói e mostra o "+vida" (como a garrafada), sem o aviso de administrador. */
function heal(world: World, p: Player): void {
  const amount = p.maxHp - p.hp;
  p.hp = p.maxHp;
  (world as unknown as { emitToViewers(p: Player, m: unknown): void }).emitToViewers(p, {
    t: 'heal',
    id: p.id,
    amount,
    hp: p.hp,
  });
}
function start(files: Record<string, string>): void {
  const log = () => {};
  const maps = Object.entries(files).map(([id, text]) => GameMap.fromTiled(JSON.parse(text) as TiledMap, id));
  const tuning = Tuning.load(null, maps, log);
  if (scene.vidaCuca) {
    const r = tuning.set('monstros', 'cuca', 'vida', scene.vidaCuca);
    if (!r.ok) throw new Error(r.erro);
  }
  const classes = loadClassDefs();
  checkClasses(classes, tuning.quests);
  const recipes = loadRecipeDefs();
  checkRecipes(recipes, tuning.items, tuning.npcs);
  const clock = new PacedClock(now);
  const store = new Memory(scene);
  dayNight = new DayNightClock(tuning.combat, Date.now);
  dayNight.turnTo(scene.noite ? 'noite' : 'dia');
  realm = new Realm(maps, {
    log,
    monsters: tuning.monsters,
    items: tuning.items,
    npcs: tuning.npcs,
    areas: tuning.areas,
    quests: tuning.quests,
    pets: loadPetDefs(),
    classes,
    recipes,
    combat: tuning.combat,
    saver: store,
    now: () => clock.now(),
    dayNight,
    pace: { get: () => clock.pace, set: (s) => clock.setPace(s) },
  });
  lobby = { realm, store: store as never, guard: new LoginGuard(() => performance.now()), online: new Map(), log };
  if (scene.cura)
    setInterval(() => {
      if (held !== null) return;
      for (const w of realm!.worlds.values())
        for (const p of w.players.values()) if (!p.dead && p.hp < p.maxHp * 0.45) heal(w, p);
    }, 200);
  setInterval(() => {
    if (held !== null) return;
    try {
      realm!.tick();
    } catch (e) {
      post({ k: 'erro', texto: why(e) });
    }
  }, TICK_MS);
}

self.onmessage = (event: MessageEvent<In>) => {
  const m = event.data;
  try {
    if (m.k === 'ligar') {
      scene = m.cena;
      start(m.mapas);
      post({ k: 'pronto' });
    } else if (m.k === 'abrir') {
      const id = m.id;
      sessions.set(
        id,
        new Session(
          lobby,
          {
            send: (d) => post({ k: 'msg', id, d }),
            close: (code, reason) => {
              sessions.delete(id);
              post({ k: 'fechada', id, code, reason });
            },
          },
          'pagina',
        ),
      );
      post({ k: 'aberta', id });
    } else if (m.k === 'msg') sessions.get(m.id)?.handle(m.d);
    else if (m.k === 'fechar') {
      sessions.get(m.id)?.disconnect();
      sessions.delete(m.id);
    } else if (m.k === 'pausa') {
      if (m.parado) held = now();
      else if (held !== null) {
        skew = performance.now() - held;
        held = null;
      }
    } else if (m.k === 'lugar' && scene.foto) {
      // (só para as fotos lado a lado: a luta começa perto do caldeirão, e não num canto escuro qualquer)
      const w = realm!.worlds.get('caverna') as unknown as {
        monsters: Map<number, { def: { id: string } }>;
        teleportMonster(q: unknown, t: { x: number; y: number }): void;
      };
      for (const q of w.monsters.values()) if (q.def.id === 'cuca') w.teleportMonster(q, { x: m.x, y: m.y });
    } else if (m.k === 'hora') {
      dayNight.turnTo(m.noite ? 'noite' : 'dia');
      realm!.announce({ t: 'time', at: Math.round(dayNight.position()) });
    }
  } catch (e) {
    post({ k: 'erro', texto: why(e) });
  }
};
