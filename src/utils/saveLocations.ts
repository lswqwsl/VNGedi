import { EnvPaths } from './fileUtils';

export interface SaveLocationHint {
  engine: string;
  description: string;
  /** Paths using placeholders resolved from `EnvPaths` if available. */
  resolvePath?: (env: EnvPaths) => string | null;
}

const joinPath = (base: string | null, ...parts: string[]): string | null => {
  if (!base) return null;
  const sep = base.includes('\\') ? '\\' : '/';
  const trimmed = base.replace(/[\\/]+$/, '');
  return [trimmed, ...parts].join(sep);
};

/** Well-known save directories shown in the "我的存档在哪？" finder. */
export const SAVE_LOCATIONS: SaveLocationHint[] = [
  {
    engine: 'Ren\'Py（全局 / persistent）',
    description: '%APPDATA%\\RenPy\\<游戏目录>\\（也常在游戏目录 game/saves/）',
    resolvePath: (env) => joinPath(env.appData, 'RenPy'),
  },
  {
    engine: 'Unity / Easy Save / Naninovel',
    description: '%USERPROFILE%\\AppData\\LocalLow\\<工作室>\\<游戏>\\',
    resolvePath: (env) => env.localLow,
  },
  {
    engine: 'Unreal Engine (GVAS)',
    description: '%LOCALAPPDATA%\\<游戏名>\\Saved\\SaveGames\\',
    resolvePath: (env) => env.localAppData,
  },
  {
    engine: 'Godot（user:// 存档）',
    description: '%APPDATA%\\Godot\\app_userdata\\<游戏名>\\',
    resolvePath: (env) => joinPath(env.appData, 'Godot', 'app_userdata'),
  },
  {
    engine: 'GameMaker',
    description: '%LOCALAPPDATA%\\<游戏名>\\（.ini / .json）',
    resolvePath: (env) => env.localAppData,
  },
  {
    engine: 'TyranoScript / TyranoBuilder',
    description: '通常在游戏目录 data/savedata/ 或用户目录下的 <游戏>.sav',
  },
  {
    engine: '吉里吉里 / KiriKiri Z / KAG',
    description: '通常在游戏目录 savedata/ 下（.ksd 文件）',
  },
  {
    engine: 'HTML / Twine / SugarCube',
    description: '在游戏内点 Saves → Save to Disk 导出的 .save，或使用「粘贴存档码」',
  },
  {
    engine: 'RPG Maker MV / MZ / VX / XP / 2000',
    description: 'MZ 在 save/，MV 在 www/save/，旧代在游戏主目录',
  },
  {
    engine: 'Wolf RPG Editor',
    description: '通常在游戏目录 Save/ 下（SaveData01.sav 等）',
  },
];
