const fs = require('fs');
const path = require('path');

const REMOVABLE_ITEMS = [
  'swiftshader',
  'vk_swiftshader.dll',
  'vk_swiftshader_icd.json',
  'dxcompiler.dll',
  'dxil.dll',
  'vulkan-1.dll'
];

function trimElectronRuntime(packageDir, log = () => {}) {
  const localesDir = path.join(packageDir, 'locales');
  if (fs.existsSync(localesDir)) {
    try {
      for (const entry of fs.readdirSync(localesDir)) {
        if (entry.toLowerCase() !== 'zh-cn.pak') {
          fs.rmSync(path.join(localesDir, entry), { recursive: true, force: true });
        }
      }
      log('info', '已清理 Electron 运行时多语言文件');
    } catch (e) {
      log('warn', `清理多语言文件失败: ${e.message}`);
    }
  }

  for (const item of REMOVABLE_ITEMS) {
    const itemPath = path.join(packageDir, item);
    if (!fs.existsSync(itemPath)) continue;
    try {
      fs.rmSync(itemPath, { recursive: true, force: true });
    } catch (e) {
      log('warn', `清理 ${item} 失败: ${e.message}`);
    }
  }
}

module.exports = { trimElectronRuntime };
