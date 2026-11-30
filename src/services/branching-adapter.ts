import { z } from "zod";
import type {
  BranchingDocument,
  Json,
  NarrativeChoice,
  RuntimeState,
  RuntimeView,
} from "@/types";

const choiceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  target: z.string().min(1),
  condition: z
    .object({
      variable: z.string().min(1),
      operator: z.enum(["eq", "neq", "gt", "gte", "lt", "lte"]),
      value: z.union([
        z.null(),
        z.boolean(),
        z.number(),
        z.string(),
        z.array(z.unknown()),
        z.record(z.unknown()),
      ]),
    })
    .optional(),
  effects: z
    .array(
      z.object({
        variable: z.string().min(1),
        operation: z.enum(["set", "add", "subtract"]),
        value: z.union([z.number(), z.string(), z.boolean()]),
      })
    )
    .optional(),
});

const documentSchema = z.object({
  format: z.literal("branching-v1"),
  startNodeId: z.string().min(1),
  nodes: z
    .array(
      z.object({
        id: z.string().min(1),
        type: z.literal("passage"),
        title: z.string().optional(),
        content: z.string(),
        choices: z.array(choiceSchema).optional(),
        terminal: z.boolean().optional(),
      })
    )
    .min(1),
  initialVariables: z.record(z.unknown()).optional(),
});

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export class BranchingAdapter {
  readonly id = "storyline.branching";
  readonly version = "1.0.0";
  readonly formats = ["branching-v1"] as const;
  readonly capabilities = [
    "choices",
    "conditions",
    "variables",
    "save-restore",
    "completion",
  ] as const;

  validate(input: unknown): ValidationResult {
    const parsed = documentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        valid: false,
        errors: parsed.error.issues.map(
          (i) => `${i.path.join(".")}: ${i.message}`
        ),
      };
    }
    const doc = parsed.data as BranchingDocument;
    const ids = new Set(doc.nodes.map((n) => n.id));
    const errors: string[] = [];

    if (ids.size !== doc.nodes.length)
      errors.push("Node IDs must be unique");
    if (!ids.has(doc.startNodeId))
      errors.push("Start node does not exist");

    for (const node of doc.nodes) {
      for (const choice of node.choices ?? []) {
        if (!ids.has(choice.target))
          errors.push(`Choice "${choice.id}" in node "${node.id}" points to missing node "${choice.target}"`);
      }
    }
    return { valid: errors.length === 0, errors };
  }

  initialize(input: unknown): RuntimeView {
    const result = this.validate(input);
    if (!result.valid) throw new Error(result.errors.join("; "));
    const doc = input as BranchingDocument;
    const state: RuntimeState = {
      nodeId: doc.startNodeId,
      variables: structuredClone(
        doc.initialVariables ?? {}
      ) as Record<string, Json>,
      history: [{ nodeId: doc.startNodeId, at: new Date().toISOString() }],
      completed: false,
    };
    return this.load(doc, state);
  }

  load(input: unknown, state: RuntimeState): RuntimeView {
    const doc = input as BranchingDocument;
    const node = doc.nodes.find((n) => n.id === state.nodeId);
    if (!node) throw new Error("Saved state references an unknown node");
    const availableChoices = (node.choices ?? []).filter((c) =>
      this.conditionPasses(c, state)
    );
    return { node, availableChoices, state };
  }

  execute(input: unknown, stateInput: RuntimeState, choiceId: string): RuntimeView {
    const doc = input as BranchingDocument;
    const state = structuredClone(stateInput);
    if (state.completed) throw new Error("Story is already completed");
    const node = doc.nodes.find((n) => n.id === state.nodeId);
    if (!node) throw new Error("Current node does not exist");
    const choice = (node.choices ?? []).find((c) => c.id === choiceId);
    if (!choice || !this.conditionPasses(choice, state)) {
      throw new Error("Choice is not available from the current node");
    }
    for (const effect of choice.effects ?? []) {
      const current = state.variables[effect.variable];
      if (effect.operation === "set") {
        state.variables[effect.variable] = effect.value as Json;
      } else {
        const base = typeof current === "number" ? current : 0;
        const delta =
          typeof effect.value === "number" ? effect.value : Number(effect.value);
        if (!Number.isFinite(delta))
          throw new Error("Numeric effects require numeric values");
        state.variables[effect.variable] =
          effect.operation === "add" ? base + delta : base - delta;
      }
    }
    state.nodeId = choice.target;
    state.history.push({
      nodeId: choice.target,
      choiceId,
      at: new Date().toISOString(),
    });
    const next = doc.nodes.find((n) => n.id === state.nodeId)!;
    state.completed =
      Boolean(next.terminal) || (next.choices ?? []).length === 0;
    return this.load(doc, state);
  }

  private conditionPasses(choice: NarrativeChoice, state: RuntimeState): boolean {
    if (!choice.condition) return true;
    const actual = state.variables[choice.condition.variable];
    const expected = choice.condition.value;
    switch (choice.condition.operator) {
      case "eq":
        return actual === expected;
      case "neq":
        return actual !== expected;
      case "gt":
        return Number(actual) > Number(expected);
      case "gte":
        return Number(actual) >= Number(expected);
      case "lt":
        return Number(actual) < Number(expected);
      case "lte":
        return Number(actual) <= Number(expected);
    }
  }
}

export const branchingAdapter = new BranchingAdapter();
