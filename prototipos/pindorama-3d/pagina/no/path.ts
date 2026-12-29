const join = (...p: string[]) => p.join('/').replace(/\/+/g, '/');
const dirname = (p: string) => p.replace(/\/[^/]*$/, '');
export { join, dirname };
export const resolve = join;
export default { join, dirname, resolve: join };
