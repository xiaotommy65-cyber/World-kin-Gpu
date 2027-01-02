/* ───────────── 武器造型總目錄 ─────────────
   一把武器一個檔，檔名就是武器代號。加新武器：照其中一份寫，再加進這張表。
   蓄力長槍的造型在 lance-model.ts，因為機甲手上、飛出去的也是它。 */
import { lanceSpec } from '../lance-model';
import { antimatter } from './antimatter';
import { arc } from './arc';
import { asteroid } from './asteroid';
import { blackhole } from './blackhole';
import { cutter } from './cutter';
import { drones } from './drones';
import { fist } from './fist';
import { flare } from './flare';
import { freeze } from './freeze';
import { gatling } from './gatling';
import { grapple } from './grapple';
import { laser } from './laser';
import { missile } from './missile';
import { quake } from './quake';
import { rift } from './rift';
import { rod } from './rod';
import type { WeaponModel } from './shapes';

export const armorySpec: Record<string, WeaponModel> = {
  laser,
  missile,
  asteroid,
  antimatter,
  blackhole,
  rod,
  cutter,
  freeze,
  gatling,
  quake,
  flare,
  drones,
  lance: lanceSpec,
  grapple,
  rift,
  fist,
  arc,
};
