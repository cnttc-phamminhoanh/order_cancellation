import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import react from 'eslint-plugin-react';

/**
 * Cấu hình ESLint (flat config) cho toàn bộ repo:
 *  - client/ : React + JSX chạy trên trình duyệt
 *  - server/ : Express chạy trên Node (CommonJS)
 *
 * Chạy: npm run lint   (sửa tự động: npm run lint:fix)
 */
export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/*.min.js',
      // Data tĩnh rất lớn, không phải logic cần lint
      'client/src/legacy/data.js',
      'client/src/legacy/sample-data.js',
    ],
  },

  js.configs.recommended,

  // ---------- CLIENT: mã nguồn React ----------
  {
    files: ['client/src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: {
      react,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'react/jsx-uses-vars': 'error',
    },
  },

  // ---------- CLIENT: code cũ chạy bằng biến toàn cục ----------
  // Các file trong src/legacy dùng React, DASH_DATA, useTweaks... gắn qua window
  // nên tắt no-undef để tránh báo lỗi giả.
  {
    files: ['client/src/legacy/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        React: 'readonly',
        ReactDOM: 'readonly',
        XLSX: 'readonly',
        DASH_DATA: 'readonly',
        TWEAK_DEFAULTS: 'readonly',
      },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      'no-undef': 'off',
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // Các component này được nạp động, không export ES module
      'react-refresh/only-export-components': 'off',
    },
  },

  // ---------- SERVER: Node + Express (CommonJS) ----------
  {
    files: ['server/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-console': 'off',
    },
  },

  // ---------- File cấu hình ở gốc repo ----------
  {
    files: ['*.{js,mjs,cjs}', 'client/*.config.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },
];
