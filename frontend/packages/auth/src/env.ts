// Vite build-time environment for this package. Kept apart from apiClient.ts because
// `import.meta` cannot compile under the package's CommonJS jest; jest maps this module
// to src/__tests__/__mocks__/env.ts instead.
export const API_BASE_URL: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:8000";
