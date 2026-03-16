import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { AdapterConfigFieldsProps } from "../types";
import {
  Field,
  DraftInput,
  help,
} from "../../components/agent-config-primitives";
import { RuntimeServicesJsonField } from "../runtime-json-fields";

const inputClass =
  "w-full rounded-md border border-border px-2.5 py-1.5 bg-transparent outline-none text-sm font-mono placeholder:text-muted-foreground/40";

function SecretField({
  label,
  hint,
  value,
  onCommit,
  placeholder,
}: {
  label: string;
  hint?: string;
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} hint={hint}>
      <div className="relative">
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground/50 hover:text-muted-foreground transition-colors"
        >
          {visible ? (
            <Eye className="h-3.5 w-3.5" />
          ) : (
            <EyeOff className="h-3.5 w-3.5" />
          )}
        </button>
        <DraftInput
          value={value}
          onCommit={onCommit}
          immediate
          type={visible ? "text" : "password"}
          className={inputClass + " pl-8"}
          placeholder={placeholder}
        />
      </div>
    </Field>
  );
}

export function MastraGatewayConfigFields({
  isCreate,
  values,
  set,
  config,
  eff,
  mark,
}: AdapterConfigFieldsProps) {
  return (
    <>
      {/* ---- Mastra Server URL ---- */}
      <Field
        label="Mastra Server URL"
        hint="Base URL of your Mastra server (e.g. http://localhost:4111)."
      >
        <DraftInput
          value={
            isCreate
              ? values!.url
              : eff("adapterConfig", "url", String(config.url ?? ""))
          }
          onCommit={(v) =>
            isCreate
              ? set!({ url: v })
              : mark("adapterConfig", "url", v || undefined)
          }
          immediate
          className={inputClass}
          placeholder="http://localhost:4111"
        />
      </Field>

      {/* ---- Mastra Agent ID ---- */}
      <Field
        label="Mastra Agent ID"
        hint="The agent ID registered in your Mastra instance (e.g. my-research-agent)."
      >
        <DraftInput
          value={
            isCreate
              ? values!.args
              : eff(
                  "adapterConfig",
                  "mastraAgentId",
                  String(config.mastraAgentId ?? ""),
                )
          }
          onCommit={(v) =>
            isCreate
              ? set!({ args: v })
              : mark("adapterConfig", "mastraAgentId", v || undefined)
          }
          immediate
          className={inputClass}
          placeholder="my-agent-id"
        />
      </Field>

      {/* ---- API Key (optional) ---- */}
      {!isCreate && (
        <SecretField
          label="API Key"
          hint="Bearer token for authenticated Mastra servers. Leave empty if your Mastra server has no auth."
          value={eff(
            "adapterConfig",
            "apiKey",
            String(config.apiKey ?? ""),
          )}
          onCommit={(v) =>
            mark("adapterConfig", "apiKey", v.trim() || undefined)
          }
          placeholder="sk-..."
        />
      )}

      {/* ---- Model (optional label for cost tracking) ---- */}
      <Field
        label="Model"
        hint="Model identifier shown in cost tracking (e.g. openai/gpt-5.1). The actual model is configured on the Mastra agent."
      >
        <DraftInput
          value={
            isCreate
              ? values!.model
              : eff("adapterConfig", "model", String(config.model ?? ""))
          }
          onCommit={(v) =>
            isCreate
              ? set!({ model: v })
              : mark("adapterConfig", "model", v || undefined)
          }
          immediate
          className={inputClass}
          placeholder="openai/gpt-5.1"
        />
      </Field>

      {/* ---- Prompt Template ---- */}
      <Field label="Prompt Template" hint={help.promptTemplate}>
        <DraftInput
          value={
            isCreate
              ? values!.promptTemplate
              : eff(
                  "adapterConfig",
                  "promptTemplate",
                  String(config.promptTemplate ?? ""),
                )
          }
          onCommit={(v) =>
            isCreate
              ? set!({ promptTemplate: v })
              : mark("adapterConfig", "promptTemplate", v || undefined)
          }
          immediate
          className={inputClass}
          placeholder="You are {{agent.name}} ({{agent.role}}). {{context.wakeText}}"
        />
      </Field>

      {/* ---- Advanced (edit mode only) ---- */}
      {!isCreate && (
        <>
          <Field
            label="Use streaming"
            hint="When enabled (default), uses SSE streaming. Disable to use generate() instead."
          >
            <select
              value={eff(
                "adapterConfig",
                "useStreaming",
                String(config.useStreaming ?? "true"),
              )}
              onChange={(e) =>
                mark(
                  "adapterConfig",
                  "useStreaming",
                  e.target.value === "true",
                )
              }
              className={inputClass}
            >
              <option value="true">Enabled (streaming)</option>
              <option value="false">Disabled (generate)</option>
            </select>
          </Field>

          <Field
            label="Thread strategy"
            hint="How conversation threads map to Mastra threadIds."
          >
            <select
              value={eff(
                "adapterConfig",
                "threadStrategy",
                String(config.threadStrategy ?? "per_agent"),
              )}
              onChange={(e) =>
                mark("adapterConfig", "threadStrategy", e.target.value)
              }
              className={inputClass}
            >
              <option value="per_agent">Per agent (continuous memory)</option>
              <option value="per_issue">Per issue</option>
              <option value="per_run">Per run (stateless)</option>
            </select>
          </Field>

          <Field
            label="Inject heartbeat procedure"
            hint="When enabled (default), injects the full Paperclip heartbeat procedure into the prompt."
          >
            <select
              value={eff(
                "adapterConfig",
                "injectHeartbeatProcedure",
                String(config.injectHeartbeatProcedure ?? "true"),
              )}
              onChange={(e) =>
                mark(
                  "adapterConfig",
                  "injectHeartbeatProcedure",
                  e.target.value === "true",
                )
              }
              className={inputClass}
            >
              <option value="true">Enabled</option>
              <option value="false">Disabled</option>
            </select>
          </Field>

          <Field
            label="Inject Paperclip skill"
            hint="When enabled (default), injects the Paperclip skill markdown into the prompt."
          >
            <select
              value={eff(
                "adapterConfig",
                "injectPaperclipSkill",
                String(config.injectPaperclipSkill ?? "true"),
              )}
              onChange={(e) =>
                mark(
                  "adapterConfig",
                  "injectPaperclipSkill",
                  e.target.value === "true",
                )
              }
              className={inputClass}
            >
              <option value="true">Enabled</option>
              <option value="false">Disabled</option>
            </select>
          </Field>

          <Field label="Paperclip API URL override">
            <DraftInput
              value={eff(
                "adapterConfig",
                "paperclipApiUrl",
                String(config.paperclipApiUrl ?? ""),
              )}
              onCommit={(v) =>
                mark("adapterConfig", "paperclipApiUrl", v || undefined)
              }
              immediate
              className={inputClass}
              placeholder="https://paperclip.example"
            />
          </Field>

          <RuntimeServicesJsonField
            isCreate={isCreate}
            values={values}
            set={set}
            config={config}
            mark={mark}
          />
        </>
      )}
    </>
  );
}
