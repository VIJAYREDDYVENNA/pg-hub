// Lets Metro read packages/shared, which lives outside this folder and has no node_modules of its own.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const shared = path.resolve(__dirname, '../packages/shared');
const config = getDefaultConfig(__dirname);

config.watchFolders = [...(config.watchFolders || []), shared];
config.resolver.extraNodeModules = { '@hostelhub/shared': path.join(shared, 'src') };
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

module.exports = config;
