// Линтер (план 0.6, шаг 0.8). Только для разработки: в установщик программы не попадает.
// Главная задача — правила хуков React: при переустройстве экрана разбора они ловят
// забытые зависимости useMemo/useEffect и хуки, вызванные не по правилам.
// Запуск: npm run lint. Исходное число замечаний записано в ROADMAP (раздел версии 0.6).
import js from '@eslint/js';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'release/**', 'node_modules/**', 'tests/screens/**', 'tests/fixtures/expected/**'] },
  js.configs.recommended,
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    plugins: { 'react-hooks': hooks },
    rules: {
      ...hooks.configs.recommended.rules,
      // Без плагина React линтер не видит, что переменная используется в JSX: такие предупреждения шумят.
      'no-unused-vars': ['warn', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^(_|[A-Z])', caughtErrors: 'none' }],
    },
  },
  {
    files: ['electron/**/*.cjs', 'tests/**/*.{cjs,mjs}'],
    rules: { 'no-unused-vars': ['warn', { argsIgnorePattern: '^_', caughtErrors: 'none' }] },
  },
  {
    files: ['electron/**/*.cjs', 'tests/**/*.{cjs,mjs}', '*.mjs', '*.config.*'],
    languageOptions: { ecmaVersion: 2024, globals: { ...globals.node } },
  },
  // Тесты передают функции в окно программы (win.evaluate): там есть window и document.
  { files: ['tests/**/*.{cjs,mjs}'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  {
    files: ['**/*.{js,jsx,cjs,mjs}'],
    rules: {
      // Пустой catch в программе — осознанное «не получилось, и ладно» (например, нет файла настроек).
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs' } },
];
