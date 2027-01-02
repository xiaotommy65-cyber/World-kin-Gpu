/* 不碰螢幕也能玩：有哪些功能、聽得懂哪些話、會回哪些話。全是資料，增刪一列就好，不必改程式。
   功能  FEATURES 一列一個開關，彼此獨立。存檔只記「改過的」（store.s.aid），所以刪掉一列不會弄壞舊存檔。
   指令  ORDERS 的 id 對到 src/js/assist-do.ts 的 DO；怎麼比對在 src/sim/heard.ts，不必窮舉同音字和動詞。武器的說法在 ARMS，id 和 weapons.ts 相同。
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
  { id: 'mic', of: 'voice', name: '語音', on: 1 }, // 主開關，不列在細項裡。一進遊戲就在聽，不必先用手去按
  { id: 'listen', of: 'voice', name: '什麼時候聽', on: 0, pick: ['一直聽', '先叫名字', '按住說話鍵'] },
  { id: 'duck', of: 'voice', name: '聽你說話時，遊戲小聲一點', on: 1, note: '用喇叭時比較聽得清楚' },
  { id: 'grip', of: 'voice', name: '握拳代替說話鍵', on: 0, note: '要同時開手勢' },
  { id: 'say', of: 'voice', name: '你說', on: 0, pick: ['中文', 'English'] },
  { id: 'hear', of: 'voice', name: '字幕', on: 0, pick: ['中文', 'English'] },
  { id: 'speak', of: 'voice', name: '她開口說話', on: 1 },
  { id: 'loud', of: 'voice', name: '她的音量', on: 1, lo: 0.2, hi: 1.6, unit: '倍' },
];

/** 一個動作。zh、en 是整句的說法；n 是名詞，前後可以接任何一個 WORDS 裡的動詞，所以不必把「打開」「看」「叫出」都列一遍。
    q 是聽不準時反問的話；shut 是對著它說「關掉」時改做哪個動作 */
type Order = { zh: string[]; en: string[]; n?: string[]; q?: string; shut?: string };
export const ORDERS: Record<string, Order> = {
  fire: {
    zh: [
      '開火',
      '射擊',
      '攻擊',
      '發射',
      '開砲',
      '開槍',
      '轟炸',
      '開始轟炸',
      '打下去',
      '轟下去',
      '開始射擊',
      '開始攻擊',
      '全力開火',
      '打死它',
      '打它',
      '轟它',
      '開打',
      '動手',
      '打',
      '射',
      '轟',
    ],
    en: ['fire', 'open fire', 'shoot', 'attack'],
    q: '開火',
  },
  cease: {
    zh: ['停火', '停止', '停下', '停止開火', '停止射擊', '住手', '別打了', '不要打了', '停手'],
    en: ['cease fire', 'hold fire', 'stop firing', 'stop'],
  },
  stop: { zh: ['停', '夠了', '停一下', '先停', '先停一下', '都停'], en: ['stop everything'] },
  pause: { zh: ['暫停', '時間停止', '等一下', '等等', '先暫停'], en: ['pause', 'freeze time'] },
  resume: {
    zh: ['繼續', '恢復', '開始', '開始遊戲', '進入遊戲', '取消暫停'],
    en: ['resume', 'continue', 'start', 'begin', 'go on'],
  },
  fast: { zh: ['加速', '兩倍速', '快轉', '快一點'], en: ['double speed', 'speed up', 'faster'] },
  slow: { zh: ['正常速度', '一倍速', '慢一點'], en: ['normal speed', 'slow down'] },
  list: { zh: ['清單', '武器清單', '有什麼武器', '列出武器'], en: ['list', 'weapon list'] },
  arms: {
    zh: ['選武器'],
    n: ['武器庫', '選單', '武器', '武器選單', '菜單'],
    q: '打開武器庫',
    en: ['armory', 'menu', 'weapons'],
  },
  set: { zh: ['設定'], n: ['設定', '設置', '選項'], q: '打開設定', en: ['settings', 'options'] },
  dock: { zh: ['改裝所', '換塗裝', '改裝'], n: ['改裝所', '塗裝'], q: '進改裝所', en: ['paint shop', 'change paint'] },
  codex: { zh: ['圖鑑', '成就'], n: ['圖鑑', '成就', '圖鑑與成就'], q: '打開圖鑑', en: ['codex', 'achievements'] },
  close: {
    zh: ['關閉', '返回', '回到遊戲', '關掉', '回去', '關起來', '收起來', '上一頁'],
    en: ['close', 'go back', 'back to game'],
    q: '關掉這一頁',
  },
  next: {
    zh: [
      '下一站',
      '出發',
      '躍遷',
      '下一顆星球',
      '飛過去',
      '換一顆星球',
      '去下一顆',
      '下一顆',
      '去別的星球',
      '走',
      '走吧',
      '下一個星球',
    ],
    en: ['next target', 'warp', 'jump', 'next planet'],
    q: '飛往下一站',
  },
  again: { zh: ['重建', '重建星球', '再來一次', '重來'], en: ['rebuild', 'restore planet', 'again'], q: '重建星球' },
  film: { zh: ['看重播', '重播'], n: ['重播', '回放'], en: ['replay', 'show replay'] },
  mech: {
    zh: ['變形', '變身', '機甲', '星艦', '變成機甲', '變成星艦', '變機甲', '變星艦', '切換形態'],
    en: ['transform', 'mech mode', 'ship mode'],
  },
  view: {
    zh: ['視角', '切換視角', '第一人稱', '頭盔視角', '換視角', '換個視角', '第三人稱', '座艙視角', '看'],
    en: ['switch view', 'first person', 'cockpit view'],
    q: '換視角',
  },
  slash: {
    zh: ['斬擊', '揮刀', '砍下去', '砍它', '用刀', '刀', '砍', '斬', '近戰', '光刃'],
    n: ['刀', '光刃', '近戰'],
    en: ['slash', 'blade'],
  },
  gunNext: {
    zh: ['下一把', '換武器', '下一把武器', '換一把', '換別的武器', '換', '下一個'],
    en: ['next weapon', 'change weapon'],
  },
  gunPrev: {
    zh: ['上一把', '上一把武器', '上一個', '換回來', '換回去', '換回上一把'],
    en: ['previous weapon', 'last weapon'],
  },
  map: {
    zh: ['星圖', '圖'],
    n: ['星圖', '地圖', '銀河星圖', '銀河地圖', '星際地圖', '宇宙地圖', '航圖', '銀河'],
    en: ['star map', 'open map', 'map'],
    q: '開星圖',
  },
  orbit: {
    zh: ['離軌', '入軌', '離開軌道', '進入軌道', '脫離軌道', '回到軌道', '自由飛行', '起飛', '環繞星球'],
    en: ['leave orbit', 'enter orbit', 'orbit'],
    q: '離開或進入軌道',
  },
  ahead: {
    zh: ['前進', '往前', '往前飛', '向前', '向前飛', '直直飛', '往前走', '飛'],
    en: ['forward', 'go forward', 'full ahead', 'move'],
  },
  halt: {
    zh: ['煞車', '剎車', '停住', '停在這裡', '減速', '停下來', '不要動', '別動'],
    en: ['brake', 'full stop', 'hold position'],
  },
  dodge: { zh: ['閃避', '閃', '閃開', '躲開', '躲', '迴避', '側閃'], en: ['evade', 'dodge'] },
  dodgeL: { zh: ['往左閃', '左閃', '向左閃', '往左躲', '左邊閃開', '往左閃避'], en: ['dodge left', 'evade left'] },
  dodgeR: { zh: ['往右閃', '右閃', '向右閃', '往右躲', '右邊閃開', '往右閃避'], en: ['dodge right', 'evade right'] },
  cruise: {
    zh: ['巡航', '自動巡航', '開始巡航', '自動公轉', '繞一圈', '繞著飛', '繞著星球飛', '慢慢繞'],
    en: ['cruise', 'circle around'],
  },
  low: {
    zh: ['低空', '低空飛行', '貼地飛', '貼地飛行', '貼著地面飛', '飛低一點', '降低高度', '靠近地面', '掠地'],
    en: ['fly low', 'low altitude'],
  },
  high: { zh: ['飛高一點', '拉高', '升高', '離開地面', '爬升', '往上爬升'], en: ['climb', 'fly higher'] },
  near: { zh: ['拉近', '靠近', '靠近一點', '近一點', '放大'], en: ['zoom in', 'closer'] },
  far: { zh: ['拉遠', '遠一點', '退後', '退後一點', '縮小'], en: ['zoom out', 'further'] },
  dash: { zh: ['衝刺', '衝', '衝過去', '往前衝', '噴射'], en: ['boost', 'dash', 'punch it'] },
  lock: { zh: ['鎖定', '鎖定目標', '瞄準', '瞄準它', '鎖住它'], en: ['lock on', 'lock target'] },
  left: { zh: ['左轉', '往左', '向左', '往左轉', '向左轉', '左邊'], en: ['turn left', 'go left', 'left'] },
  right: { zh: ['右轉', '往右', '向右', '往右轉', '向右轉', '右邊'], en: ['turn right', 'go right', 'right'] },
  up: { zh: ['往上', '向上', '往上捲', '上面'], en: ['go up', 'scroll up', 'up'] },
  down: { zh: ['往下', '向下', '往下捲', '下面'], en: ['go down', 'scroll down', 'down'] },
  click: { zh: ['點這裡', '按下', '確定', '點一下'], en: ['click', 'press', 'tap', 'confirm'] },
  marks: { zh: ['顯示編號', '編號', '顯示號碼'], en: ['show numbers', 'numbers'] },
  clean: { zh: ['隱藏編號', '收起編號', '關掉編號'], en: ['hide numbers'] },
  center: { zh: ['置中', '回到中間'], en: ['center', 'recenter'] },
  tune: { zh: ['校準', '重新校準'], en: ['calibrate'] },
  photo: { zh: ['拍照', '拍一張', '截圖'], en: ['take a photo', 'take a picture'] },
  quiet: { zh: ['安靜', '別說話', '不要說話'], en: ['be quiet', 'mute voice'] },
  talk: { zh: ['可以說話了', '跟我說話'], en: ['talk to me', 'unmute voice'] },
  sleep: { zh: ['先別聽', '休息一下'], en: ['stop listening', 'go to sleep'] },
  micOff: {
    zh: [
      '關閉語音',
      '關掉語音',
      '不要聽了',
      '別聽了',
      '關麥克風',
      '關掉麥克風',
      '語音關掉',
      '麥克風關掉',
      '不要用語音',
    ],
    en: ['turn off voice', 'voice off', 'microphone off'],
    n: [],
    q: '關掉語音',
  },
  camOn: {
    zh: ['打開手勢', '開手勢', '用手勢', '打開鏡頭', '開鏡頭'],
    en: ['hand control', 'camera on'],
    q: '打開手勢',
  },
  camOff: {
    zh: ['關掉手勢', '關閉手勢', '關鏡頭', '關掉鏡頭', '關閉鏡頭', '不要用手勢', '手勢關掉'],
    en: ['camera off', 'hands off'],
    q: '關掉手勢',
  },
  help: {
    zh: ['可以說什麼', '怎麼玩', '說明', '有什麼指令', '有哪些指令', '指令有哪些', '幫助', '救命'],
    en: ['what can i say', 'help'],
  },
};
/** 可以叫副駕瞄的東西。遊戲裡真的有的才放進來；要新增就在這裡加一列，怎麼找到它寫在 js/assist-aim.ts */
export const AIMS: Record<string, { zh: string[]; en: string[] }> = {
  core: { zh: ['主砲', '主砲核心', '核心', '大砲'], en: ['cannon', 'core'] },
  gen: { zh: ['護盾', '護盾產生器', '護罩'], en: ['shield', 'shield generator'] },
  tur: { zh: ['砲塔', '砲台'], en: ['turret'] },
  eng: { zh: ['引擎', '推進器'], en: ['engine'] },
  flag: { zh: ['旗艦', '母艦'], en: ['flagship'] },
  foe: { zh: ['敵機', '敵人', '敵艦', '最近的敵機', '最近的敵人', '戰機'], en: ['enemy', 'nearest enemy'] },
  city: { zh: ['城市', '都市', '市區', '大樓', '有人的地方'], en: ['city'] },
  rock: { zh: ['隕石', '隕星', '石頭', '小行星', '碎石'], en: ['rock', 'asteroid'] },
  moon: { zh: ['衛星', '月亮', '月球'], en: ['moon'] },
  land: { zh: ['地表', '地面', '星球', '行星', '地上'], en: ['surface', 'ground', 'planet'] },
};
/** 配著目標說的動詞。hit 會開火，aim 只對準（使用者定的：說開火才打） */
export const DEEDS = {
  hit: ['開火', '攻擊', '射擊', '發射', '轟炸', '擊落', '消滅', '幹掉', '打爆', '打掉', '毀掉', '炸掉', '打', '射', '轟', '炸'], // prettier-ignore
  aim: [
    '瞄準',
    '對準',
    '對著',
    '朝著',
    '鎖定',
    '鎖住',
    '看向',
    '看著',
    '轉向',
    '面向',
    '瞄',
    '鎖',
    '看',
    '盯',
    '找',
    '對',
  ],
  /** 武器的說法裡本身就是動作的：「砸城市」「吸敵機」也算開火 */
  both: ['砸', '吸', '切', '拉', '抓', '刺', '捶', '揍', '燒', '凍', '掃射', '切割', '劃開', '切開'],
  slash: ['砍', '斬', '揮刀'],
};
/** 句子裡的零件。fill 客氣話，直接忽略；其他是動詞 */
export const WORDS: Record<'fill' | 'open' | 'shut' | 'use' | 'pick' | 'not' | 'yes' | 'no', string[]> = {
  fill: ['來一個', '來個', '請你幫我', '你先', '請幫我', '麻煩你', '可不可以', '能不能', '我想要', '給我', '幫我', '麻煩', '可以', '我們', '我要', '我想', '現在', '馬上', '立刻', '趕快', '快點', '然後', '那個', '對它', '對著它', '朝它', '直接', '一下', '起來', '出來', '好了', '好嗎', '請', '快', '把', '再', '先', '吧', '啊', '啦', '喔', '哦', '呢', '嗎', '喵', '了', '嘛', '呀', '耶', '欸', '嗯', '給'], // prettier-ignore
  open: ['打開', '開啟', '啟動', '開一下', '叫出', '顯示', '看看', '看一下', '進入', '進去', '點開', '切到', '開', '看', '去', '找'], // prettier-ignore
  shut: ['關閉', '關掉', '關上', '收起', '退出', '離開', '結束', '關'],
  use: ['發射', '射出', '射擊', '釋放', '丟出', '放出', '打出', '使出', '啟動', '丟', '放', '射', '打', '轟'],
  pick: ['切換到', '切換成', '切換', '換成', '換到', '換上', '改用', '改成', '選擇', '選取', '裝備', '拿出', '使用', '準備', '換', '選', '拿', '用'], // prettier-ignore
  not: ['先不要', '不要再', '別再', '先別', '不要', '不准', '停止', '取消', '別'],
  yes: ['對', '是', '好', '對啊', '對呀', '對對', '對對對', '是的', '是啊', '好啊', '好的', '沒錯', '可以', '要', '嗯', '沒問題', 'ok', 'yes', 'yeah'], // prettier-ignore
  no: ['不是', '不要', '不對', '不用', '算了', '取消', '沒有', '不', 'no', 'nope'],
};
/** 設定：除了畫面上寫的名字，還可以怎麼叫它。鍵是滑桿的代號、或按鈕的 id、或標題；all 是音效加配樂 */
export const SETS: Record<string, string[]> = {
  all: ['音量', '聲音', '遊戲音量', '遊戲聲音', '全部音量', '整體音量'],
  vol: ['音效', '特效聲', '效果音', '音效音量', '爆炸聲'],
  music: ['配樂', '音樂', '背景音樂', '背景音', '音樂音量', '配樂聲音', '音樂聲音', '曲子'],
  look: ['靈敏度', '視角速度'],
  gyro: ['陀螺儀靈敏度'],
  expo: ['亮度', '螢幕亮度'],
  shake: ['震動', '畫面震動', '畫面晃動'],
  flash: ['閃光', '閃爍', '向光', '像光'],
  bGyro: ['陀螺儀', '傾斜瞄準'],
  bBuzz: ['手機震動', '震動回饋'],
  bSpace: ['立體音效', '立體聲'],
  bRadio: ['無線電'],
  bOrb: ['軌道線', '軌道弧線', '鄰星標記'],
  bCine: ['武器鏡頭'],
  bHush: ['自動收起介面', '收起介面'],
  bPoke: ['點空白開火'],
  bFoes: ['敵人', '敵機', '敵方小隊', '敵人反擊'],
  gfx: ['畫面品質'],
  pace: ['幀數', '更新率'],
  bTune: ['進階設定'],
  她的音量: ['小螢的音量', '小螢音量', '語音音量'],
  她開口說話: ['小螢說話', '小螢的聲音'],
};
export type Turn = 'up' | 'down' | 'max' | 'min' | 'half' | 'on' | 'off' | 'to';
/** 對設定做的動作。to（調到幾）由數字認出來 */
export const TURNS: Record<Exclude<Turn, 'to'>, string[]> = {
  up: ['調高一點', '調大一點', '大聲一點', '大聲點', '高一點', '大一點', '亮一點', '強一點', '快一點', '調高', '調大', '調亮', '調強', '加大', '提高', '增加', '變大', '變高', '大聲', '往上調', '開大聲', '再高', '再大', '增強', '加強', '聽不到', '聽不見', '聽不清楚', '不夠大聲', '不夠大', '不夠高'], // prettier-ignore
  down: ['調低一點', '調小一點', '小聲一點', '小聲點', '低一點', '小一點', '暗一點', '弱一點', '慢一點', '調低', '調小', '調暗', '調弱', '減少', '降低', '變小', '變低', '小聲', '往下調', '關小聲', '再低', '再小', '減弱', '太吵', '好吵', '吵死了'], // prettier-ignore
  max: ['調到最大', '調到最高', '開到最大', '最大聲', '最大', '最高', '最亮', '最強', '最快'],
  min: ['調到最小', '調到最低', '最小聲', '最小', '最低', '最暗', '最弱', '最慢'],
  half: ['調到一半', '一半'],
  on: ['打開', '開啟', '開起來', '開'],
  off: ['關閉', '關掉', '關起來', '不要', '靜音', '關'],
};
/** 已經選好一項之後才聽的短話。again 照剛才的方向再一次，back 退回一格，done 不改了。英文字是辨識程式常把單字誤寫成的樣子 */
export const NUDGES: Record<'up' | 'down' | 'again' | 'back' | 'done' | 'on' | 'off', string[]> = {
  up: ['多一點', '快一點', '快點', '往上', '向上', '拉高', '升高', 'go', 'gao', 'up', 'higher', 'louder', 'more', 'da'],
  down: [
    '少一點',
    '慢一點',
    '慢點',
    '往下',
    '向下',
    '拉低',
    'd',
    'di',
    'dee',
    'down',
    'lower',
    'quieter',
    'less',
    'shao',
    'xiao',
  ],
  again: ['一點', '再一點', '再來', '再來一點', '還要', '還有', '繼續', '不夠', '還不夠', '再', '再多一點點', 'again'],
  back: ['太多了', '過頭了', '回去一點', '太過了', '退一點', '太多'],
  done: ['好了', '可以了', '這樣就好', '就這樣', '這樣可以', '剛好', '剛剛好', 'ok'],
  on: ['打開', '開起來', '開啟', 'on'],
  off: ['關掉', '關起來', '關閉', '不要開', 'off'],
};
export const ARMS: Record<string, { zh: string[]; en: string[] }> = {
  laser: { zh: ['雷射', '軌道雷射', '光束', '光', '光線'], en: ['laser', 'orbital laser'] },
  missile: { zh: ['飛彈', '洲際飛彈', '導彈', '炸彈', '追蹤飛彈'], en: ['missiles', 'missile'] },
  asteroid: { zh: ['小行星', '隕石', '石頭', '砸', '大石頭'], en: ['asteroid', 'meteor'] },
  antimatter: { zh: ['反物質', '反物質炸彈', '大炸', '核彈', '紫光'], en: ['antimatter'] },
  blackhole: { zh: ['黑洞', '微型黑洞', '吸', '重力'], en: ['black hole'] },
  rod: { zh: ['穿甲棒', '動能穿甲棒', '釘子', '棍子', '鐵棒', '鋼釘'], en: ['kinetic rod', 'rod'] },
  cutter: { zh: ['切割環', '行星切割環', '切', '切割', '劃開', '七個'], en: ['cutter', 'planet cutter'] },
  freeze: {
    zh: ['冰凍', '冰凍射線', '冷凍', '冷凍光束', '冰凍光束', '冰', '凍', '結冰', '冷'],
    en: ['freeze', 'freeze ray', 'freeze beam', 'ice'],
  },
  gatling: { zh: ['機砲', '旋管機砲', '機槍', '連發', '掃射', '機關槍'], en: ['gatling', 'machine gun'] },
  quake: { zh: ['震盪樁', '地震', '地殼震盪樁', '震動', '搖', '震盪'], en: ['quake', 'earthquake'] },
  flare: { zh: ['日冕', '太陽風', '日冕導流錨', '火', '燒', '太陽', '火焰'], en: ['solar flare', 'flare'] },
  drones: { zh: ['獵機', '無人機群', '自律獵機群', '無人機', '飛機', '小飛機'], en: ['drones', 'hunter drones'] },
  lance: { zh: ['長槍', '蓄力長槍', '槍', '刺'], en: ['lance', 'spear'] },
  grapple: { zh: ['抓鉤', '重力抓鉤', '鉤子', '拉', '抓'], en: ['grapple', 'gravity hook'] },
  rift: { zh: ['次元斬', '空間斬', '裂縫', '切開', '空間', '次元'], en: ['rift', 'dimension slash'] },
  fist: { zh: ['鐵拳', '機甲鐵拳', '拳頭', '捶', '揍'], en: ['iron fist', 'fist'] },
  arc: { zh: ['電弧', '電弧網', '閃電', '電', '雷'], en: ['arc net', 'lightning'] },
};

/** 回話：id → [中文字幕, 英文, 錄音]。有錄音的，英文要和錄音一字不差 */
export const LINES: Record<string, [string, string, string?]> = {
  hello: ['我在。慢慢來，不急。', 'Online. Take your time.'],
  yes: ['我在聽。', 'Go ahead.'],
  huh: ['沒聽清楚，再說一次好嗎？', 'Say again?'],
  gone: ['這顆已經毀滅了，說「下一站」就出發。', 'Nothing left here. Say next target.'],
  away: ['還在路上，到了再開火。', 'Still in transit.'],
  micOff: ['好，不聽了。想再用，到設定裡打開。', 'Voice control off.'],
  sleep: ['好，想找我就叫我。', 'Standing by. Call my name.'],
  fire: ['開火。', 'Firing.'],
  cease: ['停火了。', 'Holding fire.'],
  pause: ['時間停住了。', 'Time frozen.'],
  resume: ['繼續。', 'Resuming.'],
  fast: ['兩倍速。', 'Double speed.'],
  slow: ['正常速度。', 'Normal speed.'],
  open: ['打開了，說號碼就能選。', 'Open. Say a number to choose.'],
  list: ['說號碼就換。', 'Say a number.'],
  back: ['換回來了。', 'Switched back.'],
  aimed: ['對準了。說「開火」就打。', "Lock held. Whenever you're ready.", 'p1_target_lock'],
  aimgo: ['對準就打。', 'On it.'],
  shielded: ['對準主砲核心。護盾產生器還在，先打它會快很多。', 'Core in sight. Shield generator still up.'],
  noflag: ['這裡沒有旗艦。', 'No flagship here.'],
  nopart: ['那個部位已經打壞了。', 'Already destroyed.'],
  nofoe: ['附近沒有敵機。', 'No hostiles nearby.'],
  nocity: ['這附近找不到還有人的城市。', 'No living city in reach.'],
  norock: ['附近沒有隕石。', 'No rocks nearby.'],
  nomoon: ['這顆星球沒有衛星了。', 'No moon here.'],
  noland: ['離星球太遠，先飛近一點。', 'Too far from the surface.'],
  cruise: ['慢慢繞。說「停」就停下。', 'Cruising.'],
  skim: ['貼著地面飛。說「停」就停下。', 'Going low.'],
  high: ['拉高。', 'Climbing.'],
  zoom: ['好。', 'Copy.'],
  end: ['已經到底了。', 'That is the limit.'],
  nolock: ['現在沒有可以鎖定的目標。', 'Nothing to lock.'],
  noslash: ['離星球太遠，砍不到。靠近一點再說。', 'Too far to slash.'],
  nodash: ['還在喘，等一下就能再衝。', 'Thrusters recharging.'],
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
