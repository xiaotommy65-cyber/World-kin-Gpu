/* 錄音檔的調整表：哪些要循環、各放多大聲、哪些要分頻補中高音、哪些有三版輪流放。加錄音檔時改這裡，不必動程式 */
// 按住才響的循環音，錄音檔一律剛好 2 秒
export const LOOPS = [
    'laser',
    'wind',
    'cutter',
    'freeze',
    'gatling',
    'blackhole',
    'lance_charge',
    'lance_charge_overdrive',
    'grapple_strain',
    'fist_charge',
  ],
  // 錄音檔做得一樣響，但遊戲裡的音量是照合成音調的（大爆炸響、警報輕）。這裡拉開一半的差距。
  // 大爆炸頂多 1.1 倍左右，層次靠把小聲音往下放，否則疊起來會破音。沒列的一律 0.7
  BALANCE = {
    blackhole: 1.12,
    collapse: 1.15,
    collapse_antimatter: 1.15,
    collapse_blackhole: 1.05,
    collapse_shatter: 1.2,
    rise: 1,
    lance_throw: 1,
    lance_catch: 0.8,
    erupt: 1.15,
    asteroid: 0.94,
    flare: 0.93,
    cutter: 0.91,
    jump: 0.86,
    charge: 0.85,
    antimatter: 0.78,
    dash: 0.84,
    laser: 0.95,
    burst: 0.82,
    quake: 0.9,
    shield: 0.59,
    bolt: 1.05,
    shutter: 0.56,
    blade: 0.42,
    drone: 0.55,
    morph: 0.55,
    warn: 1.35,
    siren: 0.44,
    fist_squeeze: 0.95,
    fist_crush: 0.9,
    fist_tear: 0.95,
    fist_hit: 0.95,
    fist_blowout: 1,
    metal_hit_light: 0.8,
    metal_hit_heavy: 0.95,
  },
  // 這幾顆錄音的力氣幾乎都在超低音，手機喇叭放不出來。解開時分成兩段：[160 Hz 以下、240 Hz 以上] 各乘幾倍。
  // 搭檔重做的檔案進來後，把那一列刪掉
  LEAN: Record<string, [number, number]> = {
    laser: [0.89, 2.22],
    freeze: [0.82, 1.43],
    charge: [1, 1.8],
    flag_cannon: [1, 2.25],
    quake: [0.7, 1.23],
    tidal_wave: [1, 4.6],
    fist_grab: [0.85, 1.6],
    fist_hit: [1, 1.3],
    fist_blowout: [0.9, 1.3],
    metal_groan: [0.4, 4],
    metal_groan_2: [0.6, 1.7],
    metal_groan_3: [0.35, 5],
    metal_hit_heavy: [0.65, 2.2],
    metal_hit_heavy_2: [0.75, 1.5],
  },
  // 常出現的聲音各有三版錄音輪著放，連續打才不會像複製貼上：[錄音, 和主檔一樣大聲要乘幾倍]
  TAKES: Record<string, [string, number][]> = {
    burst: [
      ['burst_2', 0.95],
      ['burst_3', 0.92],
    ],
    bolt: [
      ['bolt_2', 0.97],
      ['bolt_3', 0.97],
    ],
    rack: [
      ['rack_2', 0.74],
      ['rack_3', 0.75],
    ],
    shield: [
      ['shield_2', 1.03],
      ['shield_3', 0.96],
    ],
    dash: [
      ['dash_2', 1.03],
      ['dash_3', 1],
    ],
    boost: [
      ['boost_2', 0.98],
      ['boost_3', 0.95],
    ],
    metal_hit_light: [
      ['metal_hit_light_2', 0.5],
      ['metal_hit_light_3', 0.7],
    ],
    metal_hit_heavy: [
      ['metal_hit_heavy_2', 1.15],
      ['metal_hit_heavy_3', 0.75],
    ],
    metal_groan: [
      ['metal_groan_2', 1.05],
      ['metal_groan_3', 1.5],
    ],
  },
  // 提醒玩家的聲音：響的時候配樂也退一步，才不會被蓋掉
  ALERT = ['warn', 'charge', 'siren'];
