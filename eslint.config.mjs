import js from '@eslint/js';
import globals from 'globals';

const sharedRules = {
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',
  eqeqeq: ['error', 'always']
};

export default [
  {
    ignores: ['dist/**', 'generated/**', 'node_modules/**', 'release/**', 'data/.list-cache/**']
  },
  js.configs.recommended,
  {
    files: ['scripts/**/*.js', 'tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node }
    },
    rules: sharedRules
  },
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        chrome: 'readonly',
        importScripts: 'readonly',
        module: 'readonly',
        APP_CONFIG: 'readonly',
        Version: 'readonly',
        Domain: 'readonly',
        PaywallCleaner: 'readonly',
        Cosmetic: 'readonly',
        Sanitize: 'readonly',
        Diagnostics: 'readonly',
        Feedback: 'readonly',
        PersistentPaywall: 'readonly',
        BlockedCount: 'readonly',
        AutoReport: 'readonly'
      }
    },
    rules: sharedRules
  }
];
