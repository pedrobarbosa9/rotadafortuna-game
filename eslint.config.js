import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/.stryker-tmp/**', '**/reports/**', 'apps/server/src/database/generated/**', 'apps/server/test/postgres/generated/**', 'playwright-report/**', 'test-results/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      // Usado só onde uma regra anterior já garantiu a existência do valor.
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, argsIgnorePattern: '^_' }],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Aleatoriedade de jogo vem do Rng injetado pelo servidor.' },
      ],
    },
  },
  {
    // O mecanismo de regras é puro: sem relógio, rede, disco ou ambiente.
    files: ['packages/game-engine/src/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', 'Date', 'process', 'fetch', 'setTimeout', 'setInterval'],
      'no-restricted-imports': ['error', { patterns: ['node:*', '@rota/server*', '@rota/web*', 'react*', 'socket.io*'] }],
    },
  },
  {
    // As salas dividem uma conexão com o SQLite, e o adaptador só isola transações entre si: uma escrita avulsa
    // cairia na transação de outra sala e poderia ser desfeita junto com ela.
    files: ['apps/server/src/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: [
            "CallExpression[callee.property.name=/^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/]",
            ":matches([callee.object.object.name='db'], [callee.object.object.property.name='db'])",
            ":not(CallExpression[callee.property.name='$transaction'] *)",
          ].join(''),
          message: 'Escrita no banco só dentro de $transaction. Veja docs/ARCHITECTURE.md, "Toda escrita em transação".',
        },
        {
          selector: "CallExpression[callee.property.name=/^\\$executeRaw/]:not(CallExpression[callee.property.name='$transaction'] *)",
          message: 'Escrita no banco só dentro de $transaction. Veja docs/ARCHITECTURE.md, "Toda escrita em transação".',
        },
        {
          selector: "TaggedTemplateExpression[tag.property.name=/^\\$executeRaw/]:not(CallExpression[callee.property.name='$transaction'] *)",
          message: 'Escrita no banco só dentro de $transaction. Veja docs/ARCHITECTURE.md, "Toda escrita em transação".',
        },
        {
          selector: "CallExpression[callee.property.name='$transaction'] > ArrayExpression[elements.length=1]",
          message: 'O Prisma executa uma lista de um item sem abrir transação. Use a forma com função.',
        },
      ],
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // O build troca __FILES__ pela lista de arquivos.
    files: ['apps/web/worker/sw.js'],
    languageOptions: { globals: { ...globals.serviceworker, __FILES__: 'readonly' } },
  },
  {
    files: ['apps/server/**', 'e2e/**', 'packages/**/{scripts,test}/**', '*.{js,ts}', '**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
);
