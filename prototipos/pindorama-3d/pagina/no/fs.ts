// (os arquivos de data/ vão dentro do pacote; nada é gravado)
import bichos from '#data/bichos.json';
import classes from '#data/classes.json';
import items from '#data/items.json';
import missoes from '#data/missoes.json';
import monsters from '#data/monsters.json';
import npcs from '#data/npcs.json';
import receitas from '#data/receitas.json';
const FILES: Record<string, string> = {
  'bichos.json': bichos,
  'classes.json': classes,
  'items.json': items,
  'missoes.json': missoes,
  'monsters.json': monsters,
  'npcs.json': npcs,
  'receitas.json': receitas,
} as never;
export function readFileSync(file: string): string {
  const text = FILES[file.split('/').pop()!];
  if (text === undefined) throw new Error(`sem o arquivo ${file}`);
  return text;
}
export const existsSync = () => false;
export const mkdirSync = () => {};
export const renameSync = () => {};
export const writeFileSync = () => {};
export const appendFileSync = () => {};
export const readdirSync = () => [];
export const rmSync = () => {};
