const { trimElectronRuntime } = require('../js/main/runtime-trim');

module.exports = async function afterPack(context) {
  trimElectronRuntime(context.appOutDir, (level, message) => {
    console.log(`[after-pack] [${level}] ${message}`);
  });
};
