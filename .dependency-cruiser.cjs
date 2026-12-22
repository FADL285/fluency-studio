/**
 * Import rules for src/. Run with `pnpm deps` (also part of `pnpm lint`).
 *
 * Layers, from the bottom up:
 *   lib         domain logic, data access, AI and auth (no React screens)
 *   components  generic UI pieces and the shared session context
 *   features    one folder per product area (screens and their widgets)
 *   app         Next.js routes, layouts and API handlers
 * A layer may import from the layers below it, never from the ones above.
 * See docs/architecture.md.
 */
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "A cycle makes load order fragile and hides which module owns what.",
      from: { path: "^src/" },
      to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
    },
    {
      name: "lib-stays-at-the-bottom",
      severity: "error",
      comment: "src/lib must not depend on UI or routes. Move shared code down into lib.",
      from: { path: "^src/lib/", pathNot: "/__tests__/" },
      to: { path: "^src/(components|features|app)/" },
    },
    {
      name: "components-stay-generic",
      severity: "error",
      comment: "src/components is shared UI; it must not reach into a feature or a route.",
      from: { path: "^src/components/" },
      to: { path: "^src/(features|app)/" },
    },
    {
      name: "features-do-not-import-routes",
      severity: "error",
      comment: "Routes compose features, not the other way round.",
      from: { path: "^src/features/" },
      to: { path: "^src/app/" },
    },
    {
      name: "no-db-in-ui",
      severity: "error",
      comment:
        "Screens and widgets talk to the server through API routes. Only lib and app may use the database.",
      from: { path: "^src/(components|features)/" },
      to: { path: "^src/lib/db/" },
    },
    {
      name: "tests-are-not-imported",
      severity: "error",
      from: { pathNot: "/__tests__/" },
      to: { path: "/__tests__/" },
    },
    {
      name: "not-to-unresolvable",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "^src/.*\\.d\\.ts$" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
    },
  },
};
