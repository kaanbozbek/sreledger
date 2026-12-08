import {
  createBackendPlugin,
  coreServices,
} from "@backstage/backend-plugin-api";
import { CatalogClient } from "@backstage/catalog-client";
import express from "express";
import Router from "express-promise-router";
import { collectorUrl, controlUrl, score } from "./model";

const DISABLED = {
  error:
    "Experiments are disabled in this environment. Fault injection only runs in demo mode against the packaged demo services.",
};

export const reliabilityPlugin = createBackendPlugin({
  pluginId: "reliability",
  register(reg) {
    reg.registerInit({
      deps: {
        db: coreServices.database,
        router: coreServices.httpRouter,
        auth: coreServices.auth,
        discovery: coreServices.discovery,
        logger: coreServices.logger,
      },
      async init({ db, router, auth, discovery, logger }) {
        const knex = await db.getClient();
        // Keep snapshots from the original polling implementation visible after upgrade.
        const legacyHistory = await knex.schema.hasTable("assessments");
        async function token(targetPluginId: string) {
          return (
            await auth.getPluginRequestToken({
              onBehalfOf: await auth.getOwnServiceCredentials(),
              targetPluginId,
            })
          ).token;
        }
        async function upstream(path: string, body?: unknown) {
          const base = await discovery.getBaseUrl("tech-insights");
          const r = await fetch(base + path, {
            method: body === undefined ? "GET" : "POST",
            headers: {
              Authorization: `Bearer ${await token("tech-insights")}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(20000),
          });
          if (!r.ok)
            throw new Error(
              `Tech Insights ${path}: ${r.status} ${(await r.text()).slice(0, 200)}`,
            );
          return r.json();
        }
        const api = Router();
        /**
         * Service form: forwards to the collector, which validates drafts with the
         * same loader as hand-written files and writes only configuration files.
         * Catalog Groups, Systems and Components feed the form's choices.
         */
        async function catalogChoices() {
          const catalog = new CatalogClient({ discoveryApi: discovery });
          const { items } = await catalog.getEntities(
            {
              filter: [{ kind: "Group" }, { kind: "System" }, { kind: "Component" }, { kind: "Resource" }],
              fields: ["kind", "metadata.name", "metadata.title"],
            },
            { token: await token("catalog") },
          );
          const of = (kind: string) =>
            items
              .filter((e) => e.kind === kind)
              .map((e) => ({ name: e.metadata.name, title: e.metadata.title ?? e.metadata.name }))
              .sort((a, b) => a.name.localeCompare(b.name));
          return { teams: of("Group"), systems: of("System"), components: of("Component"), resources: of("Resource") };
        }
        async function collector(path: string, method = "GET", body?: unknown) {
          const r = await fetch(collectorUrl + path, {
            method,
            headers: { "Content-Type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(30000),
          });
          const text = await r.text();
          let data: any;
          try {
            data = JSON.parse(text);
          } catch {
            data = { error: text.slice(0, 300) };
          }
          if (data && typeof data.detail === "string") data = { error: data.detail };
          return { status: r.status, data };
        }
        const owners = async () =>
          encodeURIComponent((await catalogChoices()).teams.map((t) => t.name).join(","));
        const manage = Router();
        manage.use(express.json({ limit: "256kb" }));
        manage.get("/", async (_req, res) => {
          const r = await collector("/manage");
          if (r.status !== 200) {
            res.status(r.status).json(r.data);
            return;
          }
          res.json({ ...r.data, ...(await catalogChoices()) });
        });
        manage.post("/test", async (req, res) => {
          const teams = (await catalogChoices()).teams.map((t) => t.name);
          const r = await collector(
            `/manage/test?owners=${encodeURIComponent(teams.join(","))}`,
            "POST",
            req.body,
          );
          // Score the preview exactly like a stored assessment: catalog facts the
          // retriever adds (owner, criticality), then the profile's equal-1 rules.
          if (r.status === 200 && r.data?.result?.facts) {
            const { facts, ...signals } = r.data.result;
            const team = String(req.body?.owner ?? "");
            const owner = `group:default/${team}`;
            const known = teams.includes(team) || req.body?.newTeam === true;
            const criticality = signals.criticality || "";
            facts.owner = Number(
              known && (signals.operator == null || signals.operator === team),
            );
            facts.criticality = Number(["tier-1", "tier-2", "tier-3"].includes(criticality));
            signals.notes = {
              ...signals.notes,
              owner: { source: "catalog", evidence: `ownedBy=${owner}, group registered=${known}` },
              criticality: { source: "configuration", evidence: criticality || "not declared" },
            };
            const observed = new Date().toISOString();
            const row = {
              timestamp: observed,
              facts: { ...facts, context: JSON.stringify({ ...signals, owner, criticality, observed }) },
            };
            const results = Object.entries(facts)
              .filter(([, v]) => v === 0 || v === 1)
              .map(([id, v]) => ({ check: { id }, result: v === 1 }));
            r.data.result = score(row, results);
          }
          res.status(r.status).json(r.data);
        });
        manage.get("/services/:name", async (req, res) => {
          const r = await collector(`/manage/services/${encodeURIComponent(req.params.name)}`);
          res.status(r.status).json(r.data);
        });
        manage.put("/services/:name", async (req, res) => {
          const create = req.query.create === "true" ? "true" : "false";
          const r = await collector(
            `/manage/services/${encodeURIComponent(req.params.name)}?create=${create}&owners=${await owners()}`,
            "PUT",
            req.body,
          );
          if (r.status === 200 && r.data.saved)
            logger.info(`Service form ${create === "true" ? "created" : "updated"} ${req.params.name}`);
          res.status(r.status).json(r.data);
        });
        manage.delete("/services/:name", async (req, res) => {
          const r = await collector(`/manage/services/${encodeURIComponent(req.params.name)}`, "DELETE");
          if (r.status === 200) logger.info(`Service form removed ${req.params.name}`);
          res.status(r.status).json(r.data);
        });
        api.use("/manage", manage);
        api.use(express.json({ limit: "2kb" }));
        api.get("/overview", async (_req, res) => {
          const data = await upstream("/lab-overview");
          if (legacyHistory) {
            for (const service of data) {
              const available = 120 - service.history.length;
              if (available <= 0) continue;
              const prior = await knex("assessments")
                .where({ service: service.name })
                .orderBy("at", "desc")
                .limit(available)
                .select("at", knex.raw("assessment->>'score' as score"));
              service.history = [...prior.reverse(), ...service.history];
            }
          }
          res.json(data);
        });
        api.post("/refresh", async (_req, res) => {
          res.json(await upstream("/lab-refresh", {}));
        });
        /** Environment summary: mode, integrations, profiles and configuration issues. */
        api.get("/status", async (_req, res) => {
          let status: any;
          try {
            const r = await fetch(`${collectorUrl}/status`, {
              signal: AbortSignal.timeout(8000),
            });
            status = await r.json();
          } catch (error) {
            res.status(503).json({ error: `Collector unavailable: ${error}` });
            return;
          }
          try {
            const catalog = new CatalogClient({ discoveryApi: discovery });
            const { items } = await catalog.getEntities(
              { filter: { kind: "Component" }, fields: ["metadata.name"] },
              { token: await token("catalog") },
            );
            const names = new Set(items.map((e) => e.metadata.name));
            for (const s of status.services ?? []) {
              s.inCatalog = names.has(s.name);
              if (!s.inCatalog)
                status.issues.push({
                  file: s.file,
                  field: "metadata.name",
                  value: s.name,
                  message:
                    "no catalog Component has this name; add catalog-info.yaml or fix the name",
                });
            }
          } catch (error) {
            logger.warn(`Catalog check for /status failed: ${error}`);
          }
          res.json(status);
        });
        async function forward(path: string, method: string, body?: unknown) {
          const r = await fetch(controlUrl + path, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(9000),
          });
          return { status: r.status, data: await r.json() };
        }
        api.get("/chaos", async (_req, res) => {
          if (!controlUrl) {
            res.json({ enabled: false, active: null, scenarios: {}, experiments: {} });
            return;
          }
          const r = await forward("/state", "GET");
          res.status(r.status).json({ enabled: true, ...r.data });
        });
        // Every state-changing route refuses outright unless a demo controller
        // is configured; the controller itself only targets packaged profiles.
        api.use(["/run", "/stop", "/reset", "/config"], (_req, res, next) => {
          if (!controlUrl) res.status(403).json(DISABLED);
          else next();
        });
        api.post("/run", async (req, res) => {
          const r = await forward("/run", "POST", req.body);
          res.status(r.status).json(r.data);
        });
        api.post("/stop", async (_req, res) => {
          const r = await forward("/stop", "POST");
          res.status(r.status).json(r.data);
        });
        api.post("/reset", async (_req, res) => {
          const r = await forward("/reset", "POST");
          res.status(r.status).json(r.data);
        });
        api.post("/config/:name/:action", async (req, res) => {
          const { name, action } = req.params;
          if (
            !/^[a-z0-9-]{1,63}$/.test(name) ||
            !["enable", "restore"].includes(action)
          ) {
            res.status(400).json({ error: "Unknown configuration preset" });
            return;
          }
          const r = await forward(`/config/${name}/${action}`, "POST");
          res.status(r.status).json(r.data);
        });
        router.use(api);
      },
    });
  },
});
