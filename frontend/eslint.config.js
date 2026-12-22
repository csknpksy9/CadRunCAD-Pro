// yarn lint: finds names that are used without being defined or imported (the build does not check this)
const globals = require("globals");
const hooks = require("eslint-plugin-react-hooks");

module.exports = [
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: { ecmaVersion: 2022, sourceType: "module", parserOptions: { ecmaFeatures: { jsx: true } }, globals: { ...globals.browser, ...globals.node, ...globals.jest } },
    plugins: { "react-hooks": hooks },
    rules: { "no-undef": "error", "no-dupe-keys": "error", "no-const-assign": "error", "no-unreachable": "error", "react-hooks/rules-of-hooks": "error" },
    linterOptions: { reportUnusedDisableDirectives: "off" },
  },
];
