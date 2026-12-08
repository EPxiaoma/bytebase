// @vitest-environment node
import { create } from "@bufbuild/protobuf";
import { expect, test } from "vitest";
import { PlanSchema } from "@/types/proto-es/v1/plan_service_pb";
import { ProjectSchema } from "@/types/proto-es/v1/project_service_pb";
import { TaskSchema } from "@/types/proto-es/v1/rollout_service_pb";
import { extractCoreDatabaseInfoFromDatabaseCreateTask } from "./issue";

const project = create(ProjectSchema, { name: "projects/app" });
const plan = create(PlanSchema, {
  specs: [
    {
      id: "create",
      config: {
        case: "createDatabaseConfig",
        value: { database: "MyDb" },
      },
    },
  ],
});

test("uses the canonical database from the task when the engine folds the requested name", () => {
  const canonicalDatabase = "projects/app/instances/mysql/databases/mydb";
  const task = create(TaskSchema, {
    target: "projects/app/instances/mysql",
    specId: "create",
    payload: { case: "databaseCreate", value: { database: canonicalDatabase } },
  });
  expect(
    extractCoreDatabaseInfoFromDatabaseCreateTask(project, task, plan).name
  ).toBe(canonicalDatabase);
});

test("uses the exact requested database with older rollout responses", () => {
  const task = create(TaskSchema, {
    target: "instances/mysql",
    specId: "create",
    payload: { case: "databaseCreate", value: {} },
  });

  expect(
    extractCoreDatabaseInfoFromDatabaseCreateTask(project, task, plan).name
  ).toBe("instances/mysql/databases/MyDb");
});
