import { createApp } from "@backstage/frontend-defaults";
import {
  ApiBlueprint,
  createFrontendModule,
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
  storageApiRef,
} from "@backstage/frontend-plugin-api";
import AssessmentIcon from "@material-ui/icons/Assessment";
import ScienceIcon from "@material-ui/icons/FlashOn";
import { Navigate } from "react-router-dom";

const reliability = createFrontendPlugin({
  pluginId: "reliability",
  extensions: [
    PageBlueprint.make({
      params: {
        path: "/reliability",
        title: "Reliability Engineering",
        icon: <AssessmentIcon />,
        routeRef: createRouteRef(),
        noHeader: true,
        loader: async () => {
          const { Dashboard } = await import("./Dashboard");
          return <Dashboard />;
        },
      },
    }),
    PageBlueprint.make({
      name: "chaos",
      params: {
        path: "/chaos",
        title: "Chaos Lab",
        icon: <ScienceIcon />,
        routeRef: createRouteRef(),
        noHeader: true,
        loader: async () => {
          const { Dashboard } = await import("./Dashboard");
          return <Dashboard chaos />;
        },
      },
    }),
    PageBlueprint.make({
      name: "landing",
      params: {
        path: "/",
        noHeader: true,
        loader: async () => <Navigate to="/reliability" replace />,
      },
    }),
  ],
});
// The discovered user-settings module replaces the storage API with one that
// needs the signals API, which this app does not install, so every page that
// reads storage (the catalog among them) failed with "No API factory available
// for dependency apiRef{plugin.signal.service}". Explicit features load after
// discovered ones, so this module's extension replaces it, disabled, and the
// app's default browser storage stays in place.
const storageFallback = createFrontendModule({
  pluginId: "app",
  extensions: [
    ApiBlueprint.make({
      name: "user-settings-storage",
      disabled: true,
      params: (defineParams) =>
        defineParams({
          api: storageApiRef,
          deps: {},
          factory: () => {
            throw new Error("user-settings storage is disabled");
          },
        }),
    }),
  ],
});

export default createApp({ features: [reliability, storageFallback] });
