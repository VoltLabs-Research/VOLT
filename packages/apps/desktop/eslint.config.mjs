import { backendEslintConfig } from '@volt/tooling/eslint-backend';

export default backendEslintConfig({
    files: ['src/**/*.ts'],
    // electron-vite builds the app into out/.
    ignores: ['out/**']
});
