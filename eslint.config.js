import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/', '**/.cache/', '**/generated/', '**/arial-metrics.ts', 'out/', 'bundle/'] },
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [...tseslint.configs.strictTypeChecked, ...tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        project: [
          './tsconfig.test.json',
          './packages/engine/tsconfig.json',
          './packages/engine/src/client/tsconfig.json',
          './packages/cli/tsconfig.json',
          './packages/skia/tsconfig.json',
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // Used where a check a few lines above already proved the value exists.
      '@typescript-eslint/no-non-null-assertion': 'off',
      // An index may be missing, and an empty string counts as missing text.
      '@typescript-eslint/no-unnecessary-condition': 'off',
      '@typescript-eslint/prefer-nullish-coalescing': [
        'error',
        { ignorePrimitives: { string: true, number: true } },
      ],
      // Selecting an element by its known type is clearer than casting it.
      '@typescript-eslint/no-unnecessary-type-parameters': 'off',
      // `void element` is how a short arrow function says that it returns nothing on purpose.
      '@typescript-eslint/no-meaningless-void-operator': 'off',
      '@typescript-eslint/no-confusing-void-expression': [
        'error',
        { ignoreArrowShorthand: true, ignoreVoidOperator: true, ignoreVoidReturningFunctions: true },
      ],
    },
  },
  // The engine runs anywhere: no Node.js modules in it, and nothing imports it through its internal files.
  {
    files: ['packages/engine/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['node:*'], message: 'The engine must not depend on Node.js. Add it to Platform.' },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/{cli,skia}/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@proscenio/engine/*', '**/engine/src/**'],
              message: 'Use the public API of @proscenio/engine.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/scripts/*.mjs'],
    languageOptions: { globals: { URL: 'readonly', console: 'readonly', process: 'readonly' } },
  },
  prettier,
);
