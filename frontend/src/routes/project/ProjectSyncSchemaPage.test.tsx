import { act, type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  buildPlanCreateRoute: vi.fn((project: string) => `/${project}/plans/create`),
  createMonacoDiffEditor: vi.fn(),
  createMonacoEditor: vi.fn(),
  diffSchema: vi.fn(async () => ({ diff: "" })),
  fetchDatabaseSchema: vi.fn(async () => ({ schema: "" })),
  fetchDatabases: vi.fn(),
  loadMonacoEditor: vi.fn(),
  getOrFetchChangelogByName: vi.fn(async () => ({
    name: "instances/source/databases/source-db/changelogs/1",
    schema: "CREATE TABLE t(id INT);",
  })),
  routePush: vi.fn(async () => {}),
  routeQuery: {
    changelog: "instances/source/databases/source-db/changelogs/1",
  } as Record<string, string>,
  saveInitialSQL: vi.fn(() => "mock-storage-key"),
  sourceDatabase: {
    name: "instances/source/databases/source-db",
    effectiveEnvironment: "",
    instanceResource: {
      name: "instances/source",
      title: "Source instance",
      engine: 1,
    },
  },
  useUnsavedChangesGuard: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/app/router", () => ({
  router: {
    beforeEach: () => () => {},
    currentRoute: {
      get value() {
        return { query: mocks.routeQuery };
      },
    },
    push: mocks.routePush,
    resolve: vi.fn((fullPath: string) => ({ fullPath })),
  },
}));

vi.mock("@/app/router/routeHelpers", () => ({
  buildPlanCreateRoute: mocks.buildPlanCreateRoute,
}));

vi.mock("@/lib/plan/initialSQLStorage", () => ({
  saveInitialSQL: mocks.saveInitialSQL,
}));

vi.mock("@/components/EngineIcon", () => ({
  EngineIcon: () => null,
}));

vi.mock("@/components/DatabaseSelect", () => ({
  DatabaseSelect: ({
    onChange,
  }: {
    onChange: (name: string, database: typeof mocks.sourceDatabase) => void;
  }) => (
    <button
      data-testid="select-source-database"
      type="button"
      onClick={() => onChange(mocks.sourceDatabase.name, mocks.sourceDatabase)}
    />
  ),
}));

vi.mock("@/components/EnvironmentSelect", () => ({
  EnvironmentSelect: () => null,
}));

vi.mock("@/components/LearnMoreLink", () => ({
  LearnMoreLink: () => null,
}));

vi.mock("@/components/ProjectPageLayout", () => ({
  ProjectPageContent: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  ProjectPageInfo: () => null,
  ProjectPageLayout: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
}));

vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SheetBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SheetContent: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  SheetFooter: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  SheetHeader: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  SheetTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock("@/hooks/useProjectByName", () => ({
  useProjectByName: () => ({ name: "projects/project", title: "Project" }),
}));

vi.mock("@/hooks/useUnsavedChangesGuard", () => ({
  useUnsavedChangesGuard: mocks.useUnsavedChangesGuard,
}));

vi.mock("@/components/monaco/core", () => ({
  createMonacoDiffEditor: mocks.createMonacoDiffEditor,
  createMonacoEditor: mocks.createMonacoEditor,
  loadMonacoEditor: mocks.loadMonacoEditor,
  setMonacoModelLanguage: vi.fn(),
}));

vi.mock("@/stores/app", () => {
  const state = {
    environmentList: [],
    fetchPreviousChangelog: vi.fn(),
    getOrFetchChangelogByName: mocks.getOrFetchChangelogByName,
    listChangelogs: vi.fn(async () => ({
      changelogs: [
        {
          name: "instances/source/databases/source-db/changelogs/1",
          planTitle: "Source changelog",
        },
      ],
      nextPageToken: "",
    })),
    projectsByName: {},
  };
  const getState = () => ({
    ...state,
    diffSchema: mocks.diffSchema,
    fetchDatabaseSchema: mocks.fetchDatabaseSchema,
    fetchDatabases: mocks.fetchDatabases,
    getDatabaseByName: () => mocks.sourceDatabase,
    getEnvironmentByName: vi.fn(),
    getOrFetchDatabaseByName: vi.fn(async () => mocks.sourceDatabase),
  });
  return {
    useAppStore: Object.assign(
      (selector: (appState: typeof state) => unknown) => selector(state),
      { getState }
    ),
  };
});

vi.mock("@/stores/modules/v1/common", async () => {
  const actual = await vi.importActual<
    typeof import("@/stores/modules/v1/common")
  >("@/stores/modules/v1/common");
  return { ...actual, projectNamePrefix: "projects/" };
});

vi.mock("@/utils", async () => {
  const actual = await vi.importActual<typeof import("@/utils")>("@/utils");
  return {
    ...actual,
    getDatabaseEnvironment: () => ({ title: "Test" }),
    getDefaultPagination: () => 50,
    getInstanceResource: (database: typeof mocks.sourceDatabase) =>
      database.instanceResource,
  };
});

import {
  MonacoEditorPanel,
  ProjectSyncSchemaPage,
  SchemaDiffViewer,
} from "./ProjectSyncSchemaPage";
import { DEFAULT_SCHEMA_DIFF_FILTER_CONFIG } from "./syncSchemaDiffUtils";

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

const click = async (element: HTMLElement) => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await flush();
};

describe("ProjectSyncSchemaPage target database search", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    mocks.useUnsavedChangesGuard.mockReset();
    mocks.createMonacoDiffEditor.mockReset();
    mocks.createMonacoDiffEditor.mockResolvedValue({
      dispose: vi.fn(),
      getModel: () => null,
      goToDiff: vi.fn(),
      layout: vi.fn(),
      setModel: vi.fn(),
    });
    mocks.createMonacoEditor.mockReset();
    mocks.loadMonacoEditor.mockReset();
    mocks.loadMonacoEditor.mockResolvedValue({
      editor: {
        createModel: vi.fn((value: string) => ({
          dispose: vi.fn(),
          getValue: () => value,
          onDidChangeContent: vi.fn(() => ({ dispose: vi.fn() })),
          setValue: vi.fn(),
        })),
      },
    });
    mocks.diffSchema.mockReset();
    mocks.diffSchema.mockResolvedValue({ diff: "" });
    mocks.fetchDatabaseSchema.mockReset();
    mocks.fetchDatabaseSchema.mockResolvedValue({ schema: "" });
    mocks.saveInitialSQL.mockReset();
    mocks.saveInitialSQL.mockReturnValue("mock-storage-key");
    mocks.routePush.mockReset();
    mocks.getOrFetchChangelogByName.mockReset();
    mocks.getOrFetchChangelogByName.mockResolvedValue({
      name: "instances/source/databases/source-db/changelogs/1",
      schema: "CREATE TABLE t(id INT);",
    });
    mocks.routeQuery = {
      changelog: "instances/source/databases/source-db/changelogs/1",
    };
    mocks.fetchDatabases.mockReset();
    mocks.fetchDatabases.mockImplementation(
      async ({ filter }: { filter?: { query?: string } }) => ({
        databases: [],
        nextPageToken: filter?.query ? "filtered-page-2" : "",
      })
    );
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  test("debounces the database name query and reuses it for load more", async () => {
    act(() => {
      root.render(<ProjectSyncSchemaPage projectId="project" />);
    });
    await flush();

    const selectButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "common.select"
    );
    expect(selectButton).toBeDefined();
    await click(selectButton!);

    const searchInput = container.querySelector("input");
    expect(searchInput).not.toBeNull();
    const initialRequestCount = mocks.fetchDatabases.mock.calls.length;
    vi.useFakeTimers();
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )?.set?.call(searchInput, "Payroll");
      searchInput!.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(mocks.fetchDatabases).toHaveBeenCalledTimes(initialRequestCount);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(mocks.fetchDatabases).toHaveBeenCalledTimes(initialRequestCount);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });

    expect(mocks.fetchDatabases).toHaveBeenCalledWith({
      parent: "projects/project",
      pageSize: 50,
      filter: { engines: [1], query: "Payroll" },
    });
    vi.useRealTimers();

    const loadMoreButton = Array.from(
      container.querySelectorAll("button")
    ).find((button) => button.textContent === "common.load-more");
    expect(loadMoreButton).toBeDefined();
    await click(loadMoreButton!);

    expect(mocks.fetchDatabases).toHaveBeenCalledWith({
      parent: "projects/project",
      pageSize: 50,
      pageToken: "filtered-page-2",
      filter: { engines: [1], query: "Payroll" },
    });
  });

  test("uses the shared unsaved changes guard", async () => {
    act(() => {
      root.render(<ProjectSyncSchemaPage projectId="project" />);
    });
    await flush();

    expect(mocks.useUnsavedChangesGuard).toHaveBeenLastCalledWith(false, {
      current: null,
    });
  });

  test("allows an environmentless source database with a valid changelog", async () => {
    mocks.routeQuery = {};
    act(() => {
      root.render(<ProjectSyncSchemaPage projectId="project" />);
    });
    await flush();

    const selectSourceDatabase = container.querySelector<HTMLElement>(
      '[data-testid="select-source-database"]'
    );
    expect(selectSourceDatabase).not.toBeNull();
    await click(selectSourceDatabase!);

    const nextButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "common.next"
    );
    expect(nextButton).toBeDefined();
    expect(nextButton).not.toBeDisabled();
  });

  test("SchemaDiffViewer isolates StrictMode hosts and survives AggregateError on dispose", async () => {
    const containers: HTMLElement[] = [];
    const originalModel = {
      dispose: vi.fn(),
      getValue: () => "CREATE TABLE t(id INT);",
      setValue: vi.fn(),
    };
    const modifiedModel = {
      dispose: vi.fn(),
      getValue: () => "CREATE TABLE t(id BIGINT);",
      setValue: vi.fn(),
      onDidChangeContent: vi.fn(() => ({ dispose: vi.fn() })),
    };
    let currentModel: { original: typeof originalModel; modified: typeof modifiedModel } | null = null;
    const editorDispose = vi.fn(() => {
      throw new AggregateError(
        [new Error("original"), new Error("modified")],
        "Encountered errors while disposing of store"
      );
    });
    const setModel = vi.fn((next: typeof currentModel) => {
      currentModel = next;
    });

    mocks.createMonacoDiffEditor.mockImplementation(
      async ({ container: host }: { container: HTMLElement }) => {
        containers.push(host);
        return {
          dispose: editorDispose,
          getModel: () => currentModel,
          layout: vi.fn(),
          setModel,
        };
      }
    );
    mocks.loadMonacoEditor.mockResolvedValue({
      editor: {
        createModel: vi
          .fn()
          .mockReturnValueOnce(originalModel)
          .mockReturnValueOnce(modifiedModel),
      },
    });

    act(() => {
      root.render(
        <StrictMode>
          <SchemaDiffViewer
            title="Diff"
            original="CREATE TABLE t(id INT);"
            modified="CREATE TABLE t(id BIGINT);"
          />
        </StrictMode>
      );
    });
    await flush();

    expect(containers).toHaveLength(2);
    expect(containers[0]).not.toBe(containers[1]);

    expect(() => {
      act(() => {
        root.unmount();
      });
    }).not.toThrow();

    expect(setModel).toHaveBeenCalledWith(null);
    expect(editorDispose).toHaveBeenCalled();
    expect(originalModel.dispose).toHaveBeenCalled();
    expect(modifiedModel.dispose).toHaveBeenCalled();
  });

  test("MonacoEditorPanel isolates StrictMode hosts and preserves keybinding context", async () => {
    const collisions: HTMLElement[] = [];
    const containers: HTMLElement[] = [];
    let changeListener: (() => void) | null = null;
    let currentValue = "";
    const setValue = vi.fn((next: string) => {
      currentValue = next;
      changeListener?.();
    });
    const disposeFns: Array<ReturnType<typeof vi.fn>> = [];

    mocks.createMonacoEditor.mockImplementation(
      async ({
        container: host,
        options,
      }: {
        container: HTMLElement;
        options?: { value?: string };
      }) => {
        await Promise.resolve();
        if (host.hasAttribute("data-keybinding-context")) {
          collisions.push(host);
        }
        host.setAttribute("data-keybinding-context", "bound");
        containers.push(host);
        currentValue = options?.value ?? "";
        const dispose = vi.fn(() => {
          host.removeAttribute("data-keybinding-context");
        });
        disposeFns.push(dispose);
        return {
          dispose,
          getModel: () => ({}),
          getValue: () => currentValue,
          layout: vi.fn(),
          onDidChangeModelContent: vi.fn((listener: () => void) => {
            changeListener = listener;
            return { dispose: vi.fn() };
          }),
          setValue,
        };
      }
    );

    const onChange = vi.fn();
    act(() => {
      root.render(
        <StrictMode>
          <MonacoEditorPanel
            content="ALTER TABLE t DROP COLUMN a;"
            language="sql"
            onChange={onChange}
          />
        </StrictMode>
      );
    });
    await flush();

    expect(containers).toHaveLength(2);
    expect(containers[0]).not.toBe(containers[1]);
    expect(collisions).toEqual([]);
    expect(
      container.querySelectorAll("[data-keybinding-context]")
    ).toHaveLength(1);

    // Deleting selected text in the editor should notify onChange.
    act(() => {
      currentValue = "ALTER TABLE t DROP COLUMN ;";
      changeListener?.();
    });
    expect(onChange).toHaveBeenCalledWith("ALTER TABLE t DROP COLUMN ;");

    // External content updates should not emit duplicate onChange calls.
    onChange.mockClear();
    act(() => {
      root.render(
        <StrictMode>
          <MonacoEditorPanel
            content="ALTER TABLE t DROP COLUMN b;"
            language="sql"
            onChange={onChange}
          />
        </StrictMode>
      );
    });
    await flush();
    expect(setValue).toHaveBeenCalledWith("ALTER TABLE t DROP COLUMN b;");
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    expect(disposeFns[1]).toHaveBeenCalledOnce();
    expect(container.querySelector("[data-keybinding-context]")).toBeNull();
  });

  test("SchemaDiffViewer renders filter settings popover with ignoreOwner option and reset", async () => {
    const onFilterConfigChange = vi.fn();
    let currentConfig = { ...DEFAULT_SCHEMA_DIFF_FILTER_CONFIG };

    const renderViewer = () => {
      root.render(
        <SchemaDiffViewer
          title="Preview"
          original="CREATE TABLE t(id INT);"
          modified="CREATE TABLE t(id INT);"
          filterConfig={currentConfig}
          onFilterConfigChange={(next) => {
            currentConfig = next;
            onFilterConfigChange(next);
            renderViewer();
          }}
          showFullscreen
        />
      );
    };

    act(() => {
      renderViewer();
    });
    await flush();

    const toolbarButtons = Array.from(container.querySelectorAll("button"));
    const filterTrigger = toolbarButtons.find((button) =>
      button.textContent?.includes("database.sync-schema.filter-settings")
    );
    expect(filterTrigger).toBeDefined();
    expect(toolbarButtons[0]).toBe(filterTrigger);

    await click(filterTrigger!);

    const labels = Array.from(document.body.querySelectorAll("label"));
    expect(labels).toHaveLength(1);
    expect(labels[0].textContent).toBe(
      "database.sync-schema.filter-ignore-owner"
    );

    await click(labels[0]);

    expect(onFilterConfigChange).toHaveBeenLastCalledWith({
      ignoreOwner: true,
    });
    expect(filterTrigger?.textContent).toContain("1");

    const resetButton = Array.from(
      document.body.querySelectorAll("button")
    ).find((button) => button.textContent === "common.reset");
    expect(resetButton).toBeDefined();
    await click(resetButton!);

    expect(onFilterConfigChange).toHaveBeenLastCalledWith(
      DEFAULT_SCHEMA_DIFF_FILTER_CONFIG
    );
  });

  test("toggling ignoreOwner filters diff viewer models and preview DDL non-destructively", async () => {
    const sourceSchema = [
      'CREATE TABLE "public"."orders" (',
      '  "id" bigint NOT NULL,',
      '  "status" text NOT NULL',
      ");",
      'ALTER TABLE "public"."orders" OWNER TO "prod_owner";',
    ].join("\n");
    const targetSchema = [
      'CREATE TABLE "public"."orders" (',
      '  "id" bigint NOT NULL',
      ");",
      'ALTER TABLE "public"."orders" OWNER TO "app_owner";',
    ].join("\n");
    const fullDiff = [
      'ALTER TABLE "public"."orders" DROP CONSTRAINT "orders_ref_fkey";',
      'ALTER TABLE "public"."orders" ADD COLUMN "status" text NOT NULL;',
      'ALTER TABLE "public"."orders" OWNER TO "prod_owner";',
    ].join("\n");

    let originalValue = "";
    let modifiedValue = "";
    const originalModel = {
      dispose: vi.fn(),
      getValue: () => originalValue,
      setValue: vi.fn((next: string) => {
        originalValue = next;
      }),
    };
    const modifiedModel = {
      dispose: vi.fn(),
      getValue: () => modifiedValue,
      setValue: vi.fn((next: string) => {
        modifiedValue = next;
      }),
      onDidChangeContent: vi.fn(() => ({ dispose: vi.fn() })),
    };
    let currentModel: {
      original: typeof originalModel;
      modified: typeof modifiedModel;
    } | null = null;

    mocks.createMonacoDiffEditor.mockImplementation(async () => ({
      dispose: vi.fn(),
      getModel: () => currentModel,
      goToDiff: vi.fn(),
      layout: vi.fn(),
      setModel: (next: typeof currentModel) => {
        currentModel = next;
      },
    }));
    mocks.loadMonacoEditor.mockResolvedValue({
      editor: {
        createModel: vi.fn((value: string) => {
          if (originalModel.getValue() === "" && value === targetSchema) {
            originalValue = value;
            return originalModel;
          }
          if (value === sourceSchema) {
            modifiedValue = value;
            return modifiedModel;
          }
          originalValue = value;
          return originalModel;
        }),
      },
    });
    mocks.getOrFetchChangelogByName.mockResolvedValue({
      name: "instances/source/databases/source-db/changelogs/1",
      schema: sourceSchema,
    });
    mocks.fetchDatabaseSchema.mockResolvedValue({ schema: targetSchema });
    mocks.diffSchema.mockResolvedValue({ diff: fullDiff });
    mocks.routeQuery = {
      changelog: "instances/source/databases/source-db/changelogs/1",
      target: "instances/source/databases/source-db",
    };

    act(() => {
      root.render(<ProjectSyncSchemaPage projectId="project" />);
    });
    await flush();

    expect(originalValue).toContain('OWNER TO "app_owner"');
    expect(modifiedValue).toContain('OWNER TO "prod_owner"');

    const filterTrigger = Array.from(container.querySelectorAll("button")).find(
      (button) =>
        button.textContent?.includes("database.sync-schema.filter-settings")
    );
    expect(filterTrigger).toBeDefined();
    await click(filterTrigger!);

    const ownerLabel = Array.from(document.body.querySelectorAll("label")).find(
      (el) => el.textContent === "database.sync-schema.filter-ignore-owner"
    );
    expect(ownerLabel).toBeDefined();
    await click(ownerLabel!);

    expect(originalValue).toContain('OWNER TO "app_owner"');
    expect(modifiedValue).toContain('OWNER TO "app_owner"');
    expect(modifiedValue).not.toContain('OWNER TO "prod_owner"');
    expect(modifiedValue).toContain('"status" text NOT NULL');

    const previewButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "database.sync-schema.preview-issue"
    );
    expect(previewButton).toBeDefined();
    await click(previewButton!);

    expect(mocks.saveInitialSQL).toHaveBeenCalledWith({
      "instances/source/databases/source-db": [
        'ALTER TABLE "public"."orders" DROP CONSTRAINT "orders_ref_fkey";',
        'ALTER TABLE "public"."orders" ADD COLUMN "status" text NOT NULL;',
      ].join("\n"),
    });

    // Reopen the filter popover and uncheck the filter to verify hidden
    // statements are restored non-destructively.
    await click(filterTrigger!);
    const reopenedOwnerLabel = Array.from(
      document.body.querySelectorAll("label")
    ).find(
      (el) => el.textContent === "database.sync-schema.filter-ignore-owner"
    );
    expect(reopenedOwnerLabel).toBeDefined();
    await click(reopenedOwnerLabel!);
    expect(originalValue).toContain('OWNER TO "app_owner"');
    expect(modifiedValue).toContain('OWNER TO "prod_owner"');
  });
});
