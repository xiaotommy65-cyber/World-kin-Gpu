import { ok } from '../kit.mjs';
import { stills } from '../stills.mjs';

export default async function vistas() {
  await stills(ok, 'vistas');
}
