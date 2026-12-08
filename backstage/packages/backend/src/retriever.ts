import { attachHistory } from "./history";
import {
  coreServices,
  createBackendModule,
  LoggerService,
} from "@backstage/backend-plugin-api";
import { CatalogClient } from "@backstage/catalog-client";
import { stringifyEntityRef } from "@backstage/catalog-model";
import { initializePersistenceContext } from "@backstage-community/plugin-tech-insights-backend";
import {
  FactRetriever,
  techInsightsFactRetrieversExtensionPoint,
  techInsightsPersistenceContextExtensionPoint,
} from "@backstage-community/plugin-tech-insights-node";
import { collectorUrl, definitions, retrieverId, Signals } from "./model";

export type Configured = { name: string; profile: string; adapter: string };

let known: { at: number; items: Configured[] } | undefined;

/** Services that have a ServiceReliability file, as the collector reports them. */
export async function configuredServices(
  logger?: LoggerService,
  maxAgeMs = 10_000,
): Promise<Configured[] | undefined> {
  if (known && Date.now() - known.at < maxAgeMs) return known.items;
  try {
    const reply = await fetch(`${collectorUrl}/services`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!reply.ok) throw new Error(`collector HTTP ${reply.status}`);
    known = { at: Date.now(), items: await reply.json() };
  } catch (error) {
    logger?.warn(`Collector service list unavailable: ${error}`);
  }
  return known?.items;
}

const CRITICALITY = ["tier-1", "tier-2", "tier-3"];

export const serviceReliability: FactRetriever = {
  id: retrieverId,
  version: "1.2.0",
  title: "Service reliability",
  entityFilter: [{ kind: "Component" }],
  schema: {
    ...Object.fromEntries(
      definitions.map((d) => [
        d.id,
        { type: "integer" as const, description: d.name },
      ]),
    ),
    context: {
      type: "string",
      description: "Source observations, evidence and the scoring profile snapshot",
    },
  },
  async handler({ discovery, auth, logger }) {
    const configured = await configuredServices(logger, 0);
    if (!configured) return [];
    const names = new Set(configured.map((c) => c.name));
    const { token } = await auth.getPluginRequestToken({
      onBehalfOf: await auth.getOwnServiceCredentials(),
      targetPluginId: "catalog",
    });
    const catalog = new CatalogClient({ discoveryApi: discovery });
    const { items } = await catalog.getEntities(
      { filter: [{ kind: "Component" }, { kind: "Group" }] },
      { token },
    );
    const groups = new Set(
      items.filter((e) => e.kind === "Group").map((e) => stringifyEntityRef(e)),
    );
    return Promise.all(
      items
        .filter((e) => e.kind === "Component" && names.has(e.metadata.name))
        .map(async (entity) => {
          const name = entity.metadata.name;
          const dependsOn = (entity.relations ?? [])
            .filter((r) => r.type === "dependsOn")
            .map((r) => r.targetRef);
          let signals: Signals = { notes: {} };
          const facts: Record<string, number | string> = Object.fromEntries(
            definitions.map((d) => [d.id, -1]),
          );
          try {
            const query = new URLSearchParams({ dependsOn: dependsOn.join(",") });
            const reply = await fetch(
              `${collectorUrl}/evidence/${encodeURIComponent(name)}?${query}`,
              { signal: AbortSignal.timeout(15000) },
            );
            if (!reply.ok) throw new Error(`collector HTTP ${reply.status}`);
            const collected = await reply.json();
            const { facts: values, ...details } = collected;
            Object.assign(facts, values);
            signals = details;
          } catch (error) {
            logger.warn(`Evidence unavailable for ${name}: ${error}`);
          }
          const owner =
            entity.relations?.find((r) => r.type === "ownedBy")?.targetRef ||
            "";
          const annotations = entity.metadata.annotations ?? {};
          const criticality =
            signals.criticality ||
            annotations["sreledger.dev/criticality"] ||
            annotations["lab.local/criticality"] ||
            "";
          // undefined: collector unreachable. null: no on-call group declared,
          // so the catalog owner must exist. A string must match the owner.
          facts.owner =
            signals.operator === undefined
              ? -1
              : Number(
                  groups.has(owner) &&
                    (signals.operator === null ||
                      owner === `group:default/${signals.operator}`),
                );
          facts.criticality = Number(CRITICALITY.includes(criticality));
          signals.notes.owner = {
            source: "catalog",
            evidence:
              signals.operator === null
                ? `ownedBy=${owner || "missing"}, group registered=${groups.has(owner)}`
                : `ownedBy=${owner}, on-call group=${signals.operator || "missing"}`,
          };
          signals.notes.criticality = {
            source: signals.criticality ? "configuration" : "catalog annotation",
            evidence: criticality || "not declared",
          };
          facts.context = JSON.stringify({
            ...signals,
            owner,
            criticality,
            observed: new Date().toISOString(),
          });
          return {
            entity: {
              kind: entity.kind,
              namespace: entity.metadata.namespace || "default",
              name,
            },
            facts,
          };
        }),
    );
  },
};
export const moduleReliability = createBackendModule({
  pluginId: "tech-insights",
  moduleId: "banking-reliability",
  register(reg) {
    reg.registerInit({
      deps: {
        providers: techInsightsFactRetrieversExtensionPoint,
        storage: techInsightsPersistenceContextExtensionPoint,
        database: coreServices.database,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        auth: coreServices.auth,
        discovery: coreServices.discovery,
        urlReader: coreServices.urlReader,
        router: coreServices.httpRouter,
      },
      async init({ providers, storage, database, router, ...context }) {
        const persistence = await initializePersistenceContext(database, {
          logger: context.logger,
        });
        const overview = await attachHistory(
          persistence.techInsightsStore,
          database,
          context.config,
          context.logger,
          async () =>
            (await configuredServices(context.logger))?.map((c) => c.name),
        );
        storage.setPersistenceContext(persistence);
        providers.addFactRetrievers({ bankingReliability: serviceReliability });
        async function collectNow() {
          const facts = await serviceReliability.handler(context);
          await persistence.techInsightsStore.insertFacts({
            id: retrieverId,
            facts,
            lifecycle: { timeToLive: { days: 7 } },
          });
          return { collected: facts.length };
        }
        let pending: ReturnType<typeof collectNow> | undefined;
        const express = await import("express");
        const api = express.Router();
        api.get("/lab-overview", (_req, res, next) => {
          overview()
            .then((rows) => res.json(rows))
            .catch(next);
        });
        api.post("/lab-refresh", (_req, res, next) => {
          pending ??= collectNow().finally(() => {
            pending = undefined;
          });
          pending.then((value) => res.json(value)).catch(next);
        });
        router.use(api);
      },
    });
  },
});
