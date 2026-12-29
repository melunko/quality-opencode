import { Rpc } from "@opencode/plugin/rpc"
import { MAX_BASE64_LENGTH } from "./questions/images.ts"
const errors = { operation_failed: { type: "object" } } as const
const text = { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false } as const
const model = { type: "object", properties: { providerID: { type: "string" }, id: { type: "string" }, variant: { type: "string" } }, required: ["providerID", "id"], additionalProperties: false } as const
const form = { sessionID: { type: "string", maxLength: 256 }, formID: { type: "string", maxLength: 256 } } as const
const pictures = { type: "object", properties: { available: { type: "boolean" }, images: { type: "array", items: { type: "object" } } }, required: ["available", "images"], additionalProperties: false } as const
export const QualityRPC = Rpc.define({
  id: "quality-opencode",
  methods: {
    settings: { input: { type: "object", properties: { change: { type: "object" } }, additionalProperties: false }, output: { type: "object", properties: { settings: { type: "object" } }, required: ["settings"], additionalProperties: false }, errors },
    improve: { input: { type: "object", properties: { text: { type: "string", maxLength: 50000 }, model }, required: ["text"], additionalProperties: false }, output: text, errors },
    next: { input: { type: "object", properties: { asked: { type: "string", maxLength: 100000 }, answered: { type: "string", maxLength: 400000 }, model }, required: ["asked", "answered"], additionalProperties: false }, output: text, errors },
    recap: { input: { type: "object", properties: { sessionID: { type: "string", maxLength: 200 } }, required: ["sessionID"], additionalProperties: false }, output: text, errors },
    offer: { input: { type: "object", properties: { sessionID: { type: "string", maxLength: 200 }, failed: { type: "boolean" } }, required: ["sessionID"], additionalProperties: false }, output: { type: "object", properties: { offer: { type: "object" } }, additionalProperties: false }, errors },
    build: { input: { type: "object", properties: { sessionID: { type: "string", maxLength: 200 }, messageID: { type: "string", maxLength: 200 }, fresh: { type: "boolean" } }, required: ["sessionID", "messageID", "fresh"], additionalProperties: false }, output: { type: "object", properties: { sessionID: { type: "string" } }, additionalProperties: false }, errors },
    pictureList: { input: { type: "object", properties: form, required: ["sessionID", "formID"], additionalProperties: false }, output: pictures, errors },
    pictureAdd: {
      input: { type: "object", properties: { ...form, image: { type: "object", properties: { id: { type: "string", maxLength: 80 }, name: { type: "string", maxLength: 1024 }, data: { type: "string", maxLength: MAX_BASE64_LENGTH } }, required: ["id", "name", "data"], additionalProperties: false } }, required: ["sessionID", "formID", "image"], additionalProperties: false },
      output: pictures, errors,
    },
    pictureRemove: { input: { type: "object", properties: { ...form, id: { type: "string", maxLength: 80 } }, required: ["sessionID", "formID", "id"], additionalProperties: false }, output: pictures, errors },
  },
  events: {},
})
