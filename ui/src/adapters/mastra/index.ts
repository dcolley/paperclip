import type { UIAdapterModule } from "../types";
import { parseMastraStdoutLine } from "@paperclipai/adapter-mastra/ui";
import { buildMastraConfig } from "@paperclipai/adapter-mastra/ui";
import { MastraConfigFields } from "./config-fields";

export const mastraUIAdapter: UIAdapterModule = {
  type: "mastra",
  label: "Mastra Agent",
  parseStdoutLine: parseMastraStdoutLine,
  ConfigFields: MastraConfigFields,
  buildAdapterConfig: buildMastraConfig,
};
