module.exports = {
  preset: "jest-expo",
  setupFiles: ["<rootDir>/tests/unit/jest-async-storage.setup.ts"],
  testPathIgnorePatterns: ["/node_modules/", "/web-admin/", "/tests/e2e/", "<rootDir>/[.]worktrees/", "<rootDir>/[.]claude/worktrees/"],
  modulePathIgnorePatterns: ["<rootDir>/.worktrees/", "<rootDir>/.claude/worktrees/"],
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|react-native-webview)"
  ],
  collectCoverageFrom: [
    "App.tsx",
    "shared/**/*.ts",
    "src/**/*.{ts,tsx}",
    "supabase/functions/_shared/**/*.ts",
    "supabase/functions/*/core.ts"
  ],
  coverageThreshold: {
    global: {
      statements: 80,
      branches: 75,
      functions: 80,
      lines: 80
    }
  }
};
