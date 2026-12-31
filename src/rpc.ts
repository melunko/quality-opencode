import { Rpc } from "@opencode/plugin/rpc"
const errors = { operation_failed: { type: "object" } } as const
const word = { type: "string" } as const
const text = { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false } as const
const model = { type: "object", properties: { providerID: { type: "string" }, id: { type: "string" }, variant: { type: "string" } }, required: ["providerID", "id"], additionalProperties: false } as const
export const QualityRPC = Rpc.define({
  id: "quality-opencode",
  methods: {
    /** The history for the GitHub panel; `look` asks the remote first what is new there. */
    git: { input: { type: "object", properties: { count: { type: "integer", minimum: 1, maximum: 2000 }, branch: { type: "string", maxLength: 250 }, look: { type: "boolean" } }, additionalProperties: false }, output: { type: "object", properties: { state: { type: "object" }, problem: word, detail: word }, additionalProperties: false }, errors },
    gitDo: { input: { type: "object", properties: { action: { type: "string", enum: ["commit", "send", "fetch", "create", "switch", "undo", "drop", "restore"] }, name: { type: "string", maxLength: 5000 } }, required: ["action"], additionalProperties: false }, output: { type: "object", properties: { branch: word, problem: word, detail: word }, additionalProperties: false }, errors },
    settings: { input: { type: "object", properties: { change: { type: "object" } }, additionalProperties: false }, output: { type: "object", properties: { settings: { type: "object" } }, required: ["settings"], additionalProperties: false }, errors },
    improve: { input: { type: "object", properties: { text: { type: "string", maxLength: 50000 }, model }, required: ["text"], additionalProperties: false }, output: text, errors },
    next: { input: { type: "object", properties: { asked: { type: "string", maxLength: 100000 }, answered: { type: "string", maxLength: 400000 }, talk: { type: "boolean" }, model }, required: ["asked", "answered"], additionalProperties: false }, output: { type: "object", properties: { ideas: { type: "array", items: { type: "string" } } }, required: ["ideas"], additionalProperties: false }, errors },
    recap: { input: { type: "object", properties: { sessionID: { type: "string", maxLength: 200 } }, required: ["sessionID"], additionalProperties: false }, output: text, errors },
    offer: { input: { type: "object", properties: { sessionID: { type: "string", maxLength: 200 }, failed: { type: "boolean" } }, required: ["sessionID"], additionalProperties: false }, output: { type: "object", properties: { offer: { type: "object" } }, additionalProperties: false }, errors },
    build: { input: { type: "object", properties: { sessionID: { type: "string", maxLength: 200 }, messageID: { type: "string", maxLength: 200 }, fresh: { type: "boolean" } }, required: ["sessionID", "messageID", "fresh"], additionalProperties: false }, output: { type: "object", properties: { sessionID: { type: "string" } }, additionalProperties: false }, errors },
    work: { input: { type: "object", properties: { sessionID: { type: "string", maxLength: 200 }, turns: { type: "integer", minimum: 1, maximum: 1000 } }, required: ["sessionID", "turns"], additionalProperties: false }, output: { type: "object", properties: { parts: { type: "array", items: { type: "object" } }, more: { type: "boolean" } }, required: ["parts", "more"], additionalProperties: false }, errors },
    detail: { input: { type: "object", properties: { sessionID: { type: "string", maxLength: 200 }, message: { type: "string", maxLength: 200 }, id: { type: "string", maxLength: 200 } }, required: ["sessionID", "message", "id"], additionalProperties: false }, output: { type: "object", properties: { text: { type: "string" }, picture: { type: "string" } }, additionalProperties: false }, errors },
  },
  events: {},
})
