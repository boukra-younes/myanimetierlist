// The app shares the website's logic (../src/lib and ../shared) instead of copying it. A few of those files use
// browser-only storage; they are swapped here for phone versions (see src/shims).
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const root = path.resolve(__dirname, '..');
const config = getDefaultConfig(__dirname);
config.watchFolders = [path.join(root, 'src/lib'), path.join(root, 'shared')];
config.resolver.nodeModulesPaths = [path.join(__dirname, 'node_modules')];

const SWAPS = { 'cache.js': 'cache.js' };
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  const from = context.originModulePath;
  const file = path.basename(name);
  if (from.startsWith(path.join(root, 'src/lib')) && name.startsWith('./') && SWAPS[file]) {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'src/shims', SWAPS[file]) };
  }
  // Packages used by the shared files come from this app's node_modules (one React), not the website's.
  const shared = from.startsWith(path.join(root, 'src/lib')) || from.startsWith(path.join(root, 'shared'));
  const bare = !name.startsWith('.') && !path.isAbsolute(name);
  const ctx = shared && bare ? { ...context, originModulePath: path.join(__dirname, 'index.js') } : context;
  return (resolve ?? context.resolveRequest)(ctx, name, platform);
};
module.exports = config;
