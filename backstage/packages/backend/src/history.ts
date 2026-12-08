import {
  DatabaseService,
  LoggerService,
  RootConfigService,
} from "@backstage/backend-plugin-api";
import { stringifyEntityRef } from "@backstage/catalog-model";
import { JsonRulesEngineFactCheckerFactory } from "@backstage-community/plugin-tech-insights-backend-module-jsonfc";
import {
  FlatTechInsightFact,
  TechInsightsStore,
} from "@backstage-community/plugin-tech-insights-node";
import { FactRow, profileOf, retrieverId, score } from "./model";

/** Evaluate the committed batch before a concurrent run can replace its inputs. */
export async function attachHistory(
  store: TechInsightsStore,
  database: DatabaseService,
  config: RootConfigService,
  logger: LoggerService,
  configured: () => Promise<string[] | undefined>,
) {
  const db = await database.getClient();
  const table = "lab_weighted_assessments";
  if (!(await db.schema.hasTable(table))) {
    await db.schema.createTable(table, (t) => {
      t.bigIncrements("revision");
      t.string("service").notNullable();
      t.timestamp("at", { useTz: true }).notNullable();
      t.jsonb("assessment").notNullable();
      t.jsonb("source").notNullable();
      t.unique(["service", "at"]);
      t.index(["service", "revision"]);
    });
  }
  const receipts = new Map<string, { at: string; tick: number }>();
  const factory = JsonRulesEngineFactCheckerFactory.fromConfig(config, {
    logger,
  });
  const insertNative = store.insertFacts.bind(store);
  store.insertFacts = async (options) => {
    await insertNative(options);
    if (options.id !== retrieverId || !options.facts.length) return;
    const batch = new Map(
      options.facts.map((f) => [stringifyEntityRef(f.entity), f]),
    );
    // JSONFC normally reads the latest row. Scope that read to the real batch
    // just written by Tech Insights, preserving the native schema and rules.
    const batchStore: TechInsightsStore = Object.create(store);
    batchStore.getLatestFactsByIds = async (
      ids,
      entity,
    ): Promise<Record<string, FlatTechInsightFact>> => {
      const fact = batch.get(entity);
      return fact && ids.includes(retrieverId)
        ? { [retrieverId]: { ...fact, id: retrieverId } }
        : {};
    };
    const checker = factory.construct(batchStore);
    const tick = performance.now();
    const rows = await Promise.all(
      options.facts.map(async (fact) => {
        const timestamp = JSON.parse(String(fact.facts.context))
          .observed as string;
        const row: FactRow = {
          timestamp,
          facts: fact.facts as FactRow["facts"],
        };
        const values = await checker.runChecks(stringifyEntityRef(fact.entity));
        const results = values.map((r) => ({
          check: { id: r.check.id },
          result: r.result,
        }));
        return {
          service: fact.entity.name,
          at: timestamp,
          assessment: score(row, results, Date.parse(timestamp)),
          source: { row, results },
        };
      }),
    );
    await db(table).insert(rows).onConflict(["service", "at"]).ignore();
    for (const row of rows) receipts.set(row.service, { at: row.at, tick });
  };
  return async () => {
    // Show the services the environment configures now. If the collector is
    // unreachable, fall back to every service that has recorded history.
    const names =
      (await configured()) ??
      (await db(table).distinct("service").pluck("service"));
    return Promise.all(
      names.map(async (name) => {
        const head = await db(table)
          .where({ service: name })
          .orderBy("revision", "desc")
          .first();
        if (!head) return undefined;
        const history = await db(table)
          .where({ service: name })
          .orderBy("revision", "desc")
          .limit(120)
          .select("at", "revision", db.raw("assessment->>'score' as score"));
        const receipt = receipts.get(name);
        const observed = Date.parse(head.assessment.timestamp);
        const maxAge = profileOf(head.source.row).maxAgeSeconds * 1000;
        const age =
          receipt && receipt.at === head.assessment.timestamp
            ? performance.now() - receipt.tick
            : Date.now() - observed;
        const assessment =
          age >= 0 && age <= maxAge
            ? head.assessment
            : score(
                head.source.row,
                head.source.results,
                observed + maxAge + 1,
              );
        return {
          name,
          revision: head.revision,
          ...assessment,
          history: history.reverse(),
        };
      }),
    ).then((rows) => rows.filter(Boolean));
  };
}
