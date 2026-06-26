import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['**/dist/**', '**/node_modules/**']),

  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
    ],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { caughtErrors: 'all' }],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.object.name="console"][callee.property.name="error"]',
          message: 'Use the shared logger from @caroline/shared instead of console.error for structured observability.',
        },
      ],
    },
  },

  {
    files: ['**/*.test.ts', '**/*.spec.ts', '**/*.test.tsx', '**/test/**/*.ts', '**/test/**/*.tsx'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      'no-restricted-syntax': 'off',
    },
  },

  {
    files: ['{apps/web,apps/ascent}/**/*.{ts,tsx}'],
    extends: [
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: { ...globals.browser },
    },
  },

  {
    files: [
      'apps/backend/**/*.ts',
      'apps/distiller/**/*.ts',
      'apps/audio-worker/**/*.ts',
      'packages/shared/**/*.ts',
      'packages/testing/**/*.ts',
    ],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
])
