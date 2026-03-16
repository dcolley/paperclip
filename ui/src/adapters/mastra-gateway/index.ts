import type { UIAdapterModule } from "../types";
import { parseMastraGatewayStdoutLine } from "@paperclipai/adapter-mastra-gateway/ui";
import { buildMastraGatewayConfig } from "@paperclipai/adapter-mastra-gateway/ui";
import { MastraGatewayConfigFields } from "./config-fields";

export const mastraGatewayUIAdapter: UIAdapterModule = {
  type: "mastra_gateway",
  label: "Mastra Gateway",
  parseStdoutLine: parseMastraGatewayStdoutLine,
  ConfigFields: MastraGatewayConfigFields,
  buildAdapterConfig: buildMastraGatewayConfig,
};
