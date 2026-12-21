const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const fs = require('node:fs');
const path = require('node:path');

// Metro follows junctions only when their physical targets are visible to its file map.
const linkedFolders = ['src', 'assets', 'node_modules']
  .map(name => path.join(__dirname, name))
  .filter(folder => fs.existsSync(folder) && fs.lstatSync(folder).isSymbolicLink())
  .map(folder => fs.realpathSync.native(folder));

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  ...(linkedFolders.length ? { watchFolders: linkedFolders } : {}),
  resolver: {
    // The engine backend was copied into the workspace and ships its own
    // node_modules. Exclude it so Metro doesn't watch it or hit Haste module
    // naming collisions while bundling the app.
    blockList: [
      /[\\/]Drive_with_engine[\\/].*/,
      // CMake creates and removes temporary folders during native builds.
      // They are not Metro inputs; watching them can crash fs.watch on Windows.
      /[\\/]android[\\/](?:app[\\/])?(?:\.cxx|\.gradle|build)(?:[\\/].*)?$/,
    ],
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
