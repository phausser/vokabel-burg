const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules/', '_site/'] },
  js.configs.recommended,
  {
    files: ['game.js', 'logic.js', 'vocabulary-access-3.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, THREE: 'readonly', Logic: 'readonly', vocabulary: 'readonly', module: 'readonly' },
    },
  },
  {
    files: ['vocabulary-access-3.js'],
    languageOptions: { globals: { vocabulary: 'off' } },
    rules: { 'no-unused-vars': 'off' },
  },
  {
    files: ['eslint.config.js', 'test/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
];
