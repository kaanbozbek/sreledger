import { createBackend } from "@backstage/backend-defaults";
import { moduleReliability } from "./retriever";
import { reliabilityPlugin } from "./portal";

const backend = createBackend();
backend.add(import("@backstage/plugin-app-backend"));
backend.add(import("@backstage/plugin-auth-backend"));
backend.add(import("@backstage/plugin-auth-backend-module-guest-provider"));
backend.add(import("@backstage/plugin-permission-backend"));
backend.add(
  import("@backstage/plugin-permission-backend-module-allow-all-policy"),
);
backend.add(import("@backstage/plugin-catalog-backend"));
backend.add(import("@backstage-community/plugin-tech-insights-backend"));
backend.add(
  import("@backstage-community/plugin-tech-insights-backend-module-jsonfc"),
);
backend.add(moduleReliability);
backend.add(reliabilityPlugin);
backend.start();
