import { readBinary, writeBinary } from '../../utils/fileUtils';
import { readMarshalStream } from '../marshal/reader';
import { writeMarshalStream } from '../marshal/writer';
import { fromDumps, materialize, samePatchedData } from '../rgss/patches';
import { loadRgssDatabase } from '../rgss/loadDatabase';
import { isRgssSavePath, rgssGameName, rgssNotASave } from '../rgss/paths';
import { SaveFormat } from '../types';
import { VxAceSave, vxaceEditor } from './editor';
import { rgssTree } from '../rgss/tree';

export const vxaceFormat: SaveFormat<VxAceSave> = {
  id: 'vxace',
  label: 'RPG Maker VX Ace',
  extensions: ['rvdata2'],
  matches: (filePath) => isRgssSavePath(filePath, 'rvdata2'),
  notASave: (filePath) => rgssNotASave(filePath, 'rvdata2', 'Save01.rvdata2, Save02.rvdata2...'),

  async read(filePath) {
    const dumps = readMarshalStream(await readBinary(filePath));
    if (dumps.length < 2) {
      throw new Error(`不是 VX Ace 存档：结构应为文件头加存档内容，实际找到 ${dumps.length} 个 Marshal 数据块`);
    }
    return { data: fromDumps(dumps) };
  },

  async write(filePath, { data }) {
    await writeBinary(filePath, writeMarshalStream(materialize(data)));
  },

  loadDatabase: (savePath) => loadRgssDatabase(savePath, { extension: 'rvdata2', archive: 'Game.rgss3a' }),
  gameName: rgssGameName,
  editor: vxaceEditor,
  tree: rgssTree,
  sameData: samePatchedData,
};
