const fs = require('node:fs');
const path = require('node:path');

// Jest skips junctions during discovery. Use the common physical root only
// when both the tests and sources were relocated together.
const tests = path.join(__dirname, '__tests__');
const source = path.join(__dirname, 'src');
const testRoot = fs.existsSync(tests) && fs.lstatSync(tests).isSymbolicLink()
  ? path.dirname(fs.realpathSync.native(tests))
  : null;
const moved = testRoot && fs.existsSync(source) &&
  path.dirname(fs.realpathSync.native(source)) === testRoot;

module.exports = {
  ...(moved ? { rootDir: testRoot } : {}),
  preset: '@react-native/jest-preset',
  setupFiles: [
    './node_modules/@react-native/jest-preset/jest/setup.js',
    path.join(__dirname, 'jest.setup.js'),
  ],
  transformIgnorePatterns: [
    'node_modules/(?!(' +
      '(jest-)?react-native' +
      '|@react-native(-community)?' +
      '|@react-native-vector-icons' +
      '|@react-navigation' +
      '|@gorhom/bottom-sheet' +
      '|react-native-reanimated' +
      '|react-native-gesture-handler' +
      '|react-native-screens' +
      '|react-native-safe-area-context' +
      '|react-native-svg' +
      '|react-native-maps' +
      '|react-native-image-picker' +
      '|react-native-worklets' +
      '|@react-native-firebase' +
      '|firebase' +
      '|@firebase' +
    ')/)',
  ],
  moduleNameMapper: {
    '\\.(ttf|otf|png|jpg|jpeg|gif|webp)$': '<rootDir>/__mocks__/fileMock.js',
  },
};