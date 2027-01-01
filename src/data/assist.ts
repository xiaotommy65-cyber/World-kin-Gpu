/* 不碰螢幕也能玩：有哪些功能、聽得懂哪些話、會回哪些話。全是資料，增刪一列就好，不必改程式。
   功能  FEATURES 一列一個開關，彼此獨立。存檔只記「改過的」（store.s.aid），所以刪掉一列不會弄壞舊存檔。
   指令  ORDERS 的 id 對到 src/js/assist-do.ts 的 DO；zh、en 是聽得懂的說法。武器的說法在 ARMS，id 和 weapons.ts 相同。
   回話  LINES 是 [中文字幕, 英文, 錄音檔名]。有第三格的她會說出來（assist/vesper/ 裡的英文錄音），沒有的只有字幕加一聲輕響；
         補錄了就把檔名填上去。AFTER 是星球毀滅之後，隔幾秒說哪一句。 */
export type Lang = 'zh' | 'en';
/** 她的名字。換名字改這裡：ear 是語音辨識可能聽成的字 */
export const NAME: Record<Lang, { say: string; ear: string[] }> = {
  zh: { say: '小螢', ear: ['小螢', '小瑩', '小營', '小盈', '小瀅', '小穎', '小英', '小贏', '曉瑩', '小影'] },
  en: { say: 'Vesper', ear: ['vesper', 'vespa', 'whisper', 'vespers', 'jasper'] },
};

/** of：屬於哪一組；on：預設值；pick：不是開關而是幾選一；lo／hi：拉桿 */
export interface Feature {
  id: string;
  of: 'hand' | 'press' | 'care' | 'voice';
  name: string;
  on: number;
  note?: string;
  pick?: string[];
  lo?: number;
  hi?: number;
  unit?: string;
}
export const FEATURES: Feature[] = [
  { id: 'part', of: 'hand', name: '用哪裡控制', on: 0, pick: ['手掌', '一根手指', '身體任何部位'] },
  { id: 'hold', of: 'hand', name: '手機怎麼擺', on: 0, pick: ['架著', '拿在手上'] },
  { id: 'edge', of: 'hand', name: '推到畫面邊緣就轉視角', on: 1 },
  { id: 'reach', of: 'hand', name: '動一點點就走很遠', on: 1, lo: 0.5, hi: 4, unit: '倍' },
  { id: 'dwell', of: 'press', name: '停著不動就是按下', on: 1 },
  { id: 'hover', of: 'press', name: '飛行時停著也會開火', on: 0, note: '關著就用畫面上的開火鍵' },
  { id: 'wait', of: 'press', name: '要停多久', on: 0.85, lo: 0.3, hi: 3, unit: '秒' },
  { id: 'pinch', of: 'press', name: '拇指碰食指就是按下', on: 1 },
  { id: 'fist', of: 'press', name: '握拳就是按下', on: 0 },
  { id: 'pop', of: 'press', name: '發出「噗」或彈舌就是按下', on: 0, note: '要用麥克風' },
  { id: 'puff', of: 'press', name: '吹一口氣就是按下', on: 0, note: '要用麥克風' },
  { id: 'steady', of: 'care', name: '濾掉手抖', on: 1 },
  { id: 'spasm', of: 'care', name: '手突然抽動時先停手', on: 0, note: '揮很快也會停一下' },
  { id: 'drift', of: 'care', name: '手累了慢慢垂下，游標不跟著掉', on: 0 },
  { id: 'listen', of: 'voice', name: '什麼時候聽', on: 0, pick: ['一直聽', '先叫名字', '按住 T 鍵'] },
  { id: 'grip', of: 'voice', name: '握拳代替 T 鍵', on: 0, note: '要同時開手勢' },
  { id: 'say', of: 'voice', name: '你說', on: 0, pick: ['中文', 'English'] },
  { id: 'hear', of: 'voice', name: '字幕', on: 0, pick: ['中文', 'English'] },
  { id: 'speak', of: 'voice', name: '她開口說話', on: 1 },
  { id: 'loud', of: 'voice', name: '她的音量', on: 1, lo: 0.2, hi: 1.6, unit: '倍' },
];

type Order = { zh: string[]; en: string[] };
export const ORDERS: Record<string, Order> = {
  fire: { zh: ['開火', '射擊', '攻擊', '開始轟炸', '打下去'], en: ['fire', 'open fire', 'shoot', 'attack'] },
  cease: {
    zh: ['停火', '停止', '停下', '停止開火', '住手', '別打了'],
    en: ['cease fire', 'hold fire', 'stop firing', 'stop'],
  },
  pause: { zh: ['暫停', '時間停止'], en: ['pause', 'freeze time'] },
  resume: { zh: ['繼續', '恢復', '開始', '開始遊戲'], en: ['resume', 'continue', 'start', 'begin', 'go on'] },
  fast: { zh: ['加速', '兩倍速', '快轉'], en: ['double speed', 'speed up', 'faster'] },
  slow: { zh: ['正常速度', '一倍速'], en: ['normal speed', 'slow down'] },
  arms: { zh: ['武器庫', '選單', '選武器'], en: ['armory', 'menu', 'weapons'] },
  set: { zh: ['設定'], en: ['settings', 'options'] },
  codex: { zh: ['圖鑑', '成就'], en: ['codex', 'achievements'] },
  close: { zh: ['關閉', '返回', '回到遊戲', '關掉'], en: ['close', 'go back', 'back to game'] },
  next: { zh: ['下一站', '出發', '躍遷', '下一顆星球', '飛過去'], en: ['next target', 'warp', 'jump', 'next planet'] },
  again: { zh: ['重建', '重建星球', '再來一次'], en: ['rebuild', 'restore planet', 'again'] },
  film: { zh: ['看重播', '重播'], en: ['replay', 'show replay'] },
  mech: { zh: ['變形', '變身', '機甲', '星艦'], en: ['transform', 'mech mode', 'ship mode'] },
  view: { zh: ['視角', '切換視角', '第一人稱', '頭盔視角'], en: ['switch view', 'first person', 'cockpit view'] },
  slash: { zh: ['斬擊', '揮刀', '砍下去'], en: ['slash', 'blade'] },
  gunNext: { zh: ['下一把', '換武器', '下一把武器'], en: ['next weapon', 'change weapon'] },
  gunPrev: { zh: ['上一把', '上一把武器'], en: ['previous weapon', 'last weapon'] },
  map: { zh: ['星圖', '打開星圖', '銀河星圖'], en: ['star map', 'open map'] },
  orbit: { zh: ['離軌', '入軌', '離開軌道', '進入軌道'], en: ['leave orbit', 'enter orbit', 'orbit'] },
  ahead: { zh: ['前進', '往前', '往前飛', '向前'], en: ['forward', 'go forward', 'full ahead', 'move'] },
  halt: { zh: ['煞車', '剎車', '停住', '停在這裡', '減速'], en: ['brake', 'full stop', 'hold position'] },
  dash: { zh: ['衝刺', '衝', '衝過去', '噴射'], en: ['boost', 'dash', 'punch it'] },
  lock: { zh: ['鎖定', '鎖定目標'], en: ['lock on', 'lock target'] },
  left: { zh: ['左轉', '往左', '向左'], en: ['turn left', 'go left', 'left'] },
  right: { zh: ['右轉', '往右', '向右'], en: ['turn right', 'go right', 'right'] },
  up: { zh: ['往上', '向上', '往上捲'], en: ['go up', 'scroll up', 'up'] },
  down: { zh: ['往下', '向下', '往下捲'], en: ['go down', 'scroll down', 'down'] },
  click: { zh: ['點這裡', '按下', '確定', '點一下'], en: ['click', 'press', 'tap', 'confirm'] },
  marks: { zh: ['顯示編號', '編號'], en: ['show numbers', 'numbers'] },
  clean: { zh: ['隱藏編號', '收起編號'], en: ['hide numbers'] },
  center: { zh: ['置中', '回到中間'], en: ['center', 'recenter'] },
  tune: { zh: ['校準', '重新校準'], en: ['calibrate'] },
  photo: { zh: ['拍照', '拍一張'], en: ['take a photo', 'take a picture'] },
  quiet: { zh: ['安靜', '別說話'], en: ['be quiet', 'mute voice'] },
  talk: { zh: ['說話', '可以說話了'], en: ['talk to me', 'unmute voice'] },
  sleep: { zh: ['先別聽', '休息一下'], en: ['stop listening', 'go to sleep'] },
  help: { zh: ['可以說什麼', '怎麼玩', '說明'], en: ['what can i say', 'help'] },
};
export const ARMS: Record<string, Order> = {
  laser: { zh: ['雷射', '軌道雷射', '光束'], en: ['laser', 'orbital laser'] },
  missile: { zh: ['飛彈', '洲際飛彈', '導彈'], en: ['missiles', 'missile'] },
  asteroid: { zh: ['小行星', '隕石'], en: ['asteroid', 'meteor'] },
  antimatter: { zh: ['反物質', '反物質炸彈'], en: ['antimatter'] },
  blackhole: { zh: ['黑洞', '微型黑洞'], en: ['black hole'] },
  rod: { zh: ['穿甲棒', '動能穿甲棒'], en: ['kinetic rod', 'rod'] },
  cutter: { zh: ['切割環', '行星切割環'], en: ['cutter', 'planet cutter'] },
  freeze: { zh: ['冰凍', '冰凍射線', '冷凍'], en: ['freeze ray', 'freeze beam', 'ice'] },
  gatling: { zh: ['機砲', '旋管機砲', '機槍'], en: ['gatling', 'machine gun'] },
  quake: { zh: ['震盪樁', '地震', '地殼震盪樁'], en: ['quake', 'earthquake'] },
  flare: { zh: ['日冕', '太陽風', '日冕導流錨'], en: ['solar flare', 'flare'] },
  drones: { zh: ['獵機', '無人機群', '自律獵機群'], en: ['drones', 'hunter drones'] },
  lance: { zh: ['長槍', '蓄力長槍'], en: ['lance', 'spear'] },
  grapple: { zh: ['抓鉤', '重力抓鉤'], en: ['grapple', 'gravity hook'] },
  rift: { zh: ['次元斬', '空間斬'], en: ['rift', 'dimension slash'] },
  fist: { zh: ['鐵拳', '機甲鐵拳'], en: ['iron fist', 'fist'] },
  arc: { zh: ['電弧', '電弧網', '閃電'], en: ['arc net', 'lightning'] },
};

/** 回話：id → [中文字幕, 英文, 錄音]。有錄音的，英文要和錄音一字不差 */
export const LINES: Record<string, [string, string, string?]> = {
  hello: ['我在。慢慢來，不急。', 'Online. Take your time.'],
  yes: ['我在聽。', 'Go ahead.'],
  huh: ['沒聽清楚，再說一次好嗎？', 'Say again?'],
  sleep: ['好，想找我就叫我。', 'Standing by. Call my name.'],
  fire: ['開火。', 'Firing.'],
  cease: ['停火了。', 'Holding fire.'],
  pause: ['時間停住了。', 'Time frozen.'],
  resume: ['繼續。', 'Resuming.'],
  fast: ['兩倍速。', 'Double speed.'],
  slow: ['正常速度。', 'Normal speed.'],
  open: ['打開了，說號碼就能選。', 'Open. Say a number to choose.'],
  close: ['好，回來了。', 'Back to the bridge.'],
  next: ['出發，前往下一站。', 'Course set. Here we go.'],
  again: ['重建需要再確認一次。', 'Confirm to rebuild.'],
  film: ['再看一次剛才那一刻。', 'Playing it back.'],
  mech: ['變形。', 'Transforming.'],
  view: ['換個視角。', 'Switching view.'],
  slash: ['斬。', 'Slash.'],
  map: ['這是我們附近的星星。', 'Star map.'],
  orbit: ['收到，改變航道。', 'Changing course.'],
  ahead: ['前進。', 'Ahead.'],
  halt: ['停住了。', 'Holding position.'],
  lock: ['鎖定完成。準備好了就可以。', "Lock held. Whenever you're ready.", 'p1_target_lock'],
  ok: ['好。', 'Copy.'],
  center: ['置中了。', 'Recentered.'],
  tune: ['在舒服的範圍裡，慢慢繞一圈。', 'Move in a slow, easy circle.'],
  tuned: ['記住你的範圍了。', 'Calibrated.'],
  photo: ['拍好了。', 'Got it.'],
  lost: [
    '雙手離開操作台了。先鎖定推進……我還在這裡陪你。',
    "Hands off the controls. Locking drive... I'm still right here with you.",
    'p0_deadman_lock',
  ],
  ease: [
    '放輕鬆。我先幫你穩住操縱桿。肩膀放低一點就好。',
    "Easy. I've got the stick for a second. Just let your shoulders drop.",
    'p0_spasm_guard',
  ],
  calm: ['穩定下來了。控制權交還給你。不用急。', 'Steady now. Handing it back to you. No rush.', 'p0_safety_restored'],
  found: ['看到你了。', 'I see you.'],
  handy: [
    '手機拿在手上的話，用說的加上傾斜手機會更輕鬆。設定裡可以換。',
    'Holding the phone? Talking and tilting is easier.',
  ],
  tilt: ['好。用說的下令，傾斜手機瞄準。', 'Talk to command, tilt to aim.'],
  help: ['這些都可以說。', 'You can say any of these.'],
  cant: ['現在還不行。', 'Not right now.'],
  deep: [
    '確認命中。震波正在擴散……留意衝擊波。',
    'Impact confirmed. Seismic bloom spreading... Watch the shockwave.',
    'p1_impact_confirmed',
  ],
  low: [
    '穿過高層薄霧了。外殼開始低鳴……我會幫你穩住姿態。',
    "Crossing the upper veil. Hull's humming... I'll keep us level.",
    'p1_atmo_descent',
  ],
  dodge: ['太近了。已經偏移航道——沒事了。', "Too close. Shifted the drift—we're clear.", 'p1_shield_evasion'],
  silence: [
    '變得很安靜呢。……再停一會兒吧。',
    "It got very quiet, didn't it? ...Just stay here a moment.",
    'p2_first_silence',
  ],
  drift: [
    '現在只剩碎石和緩慢的塵埃了。沒有什麼在趕路。',
    'Just pebbles and slow dust now. Nothing rushing to be anywhere.',
    'p2_debris_drift',
  ],
  glaze: [
    '紅色的裂縫正在凝成玻璃。又一顆星燒透了，冷卻了。',
    'The red seams are turning to glass. Another world fired and cooled.',
    'p2_glaze_cooling',
  ],
  with: [
    '呼吸還平穩嗎？不用說什麼也沒關係。我只是想確認一下。',
    "Still breathing steady? You don't have to say anything. I just wanted to check.",
    'p2_pilot_checkin',
  ],
  static: [
    '等一下。有聽到嗎？只是舊的載波訊號，慢慢忘記它原本的意思。',
    'Wait. Hear that? Just an old carrier wave, forgetting what it meant.',
    'p2_radio_static',
  ],
  leave: [
    '正在規劃離開這裡的躍遷。已經沒有東西留住訊號了。想再看一眼的話，就看吧。',
    'Plotting the jump out of here. Nothing left to hold the signal. Take one last look, if you want.',
    'p2_warp_departure',
  ],
  foe: ['有敵人靠近，小心。', 'Contacts inbound. Stay sharp.'],
  hurt: ['護盾沒了，先躲一下。', 'Shields down. Evade.'],
  laser: ['光學對準。光束長槍——切線乾淨。', 'Optics aligned. Beam lance—clean line.', 'p1_swap_beam'],
  missile: ['飛彈，就緒。', 'Missiles ready.'],
  asteroid: ['小行星，就緒。', 'Asteroid ready.'],
  antimatter: ['反物質，就緒。', 'Antimatter ready.'],
  blackhole: [
    '重力核心甦醒。穩住——空間會微微彎曲。',
    'Gravity core awake. Hold still—space bends a little.',
    'p1_swap_singularity',
  ],
  rod: ['動能齊射已上膛。重量下墜。', 'Kinetic salvo chambered. Heavy drop.', 'p1_swap_kinetic'],
  cutter: ['切割環，就緒。', 'Cutter ready.'],
  freeze: ['冰凍射線，就緒。', 'Freeze ray ready.'],
  gatling: ['機砲，就緒。', 'Gatling ready.'],
  quake: ['震盪樁，就緒。', 'Quake ready.'],
  flare: [
    '熱熔長槍就緒。下面會亮得很刺眼。',
    "Thermal lance primed. It's going to burn bright down there.",
    'p1_swap_magma',
  ],
  drones: ['獵機群，就緒。', 'Drones ready.'],
  lance: ['長槍，就緒。', 'Lance ready.'],
  grapple: ['抓鉤，就緒。', 'Grapple ready.'],
  rift: ['次元斬，就緒。', 'Rift ready.'],
  fist: ['鐵拳，就緒。', 'Fist ready.'],
  arc: ['電弧網，就緒。', 'Arc net ready.'],
};
/** 星球毀滅之後，待在原地隔幾秒說哪一句。離開或重建就不說了 */
export const AFTER: [number, string][] = [
  [10, 'silence'],
  [45, 'drift'],
  [85, 'glaze'],
  [135, 'with'],
  [195, 'static'],
];
