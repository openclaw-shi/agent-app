import { query } from "@anthropic-ai/claude-agent-sdk";
import * as readline from "readline";
import * as path from "path";

// ANSI color codes
const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  red: "\x1b[31m",
  gray: "\x1b[90m",
  bgBlue: "\x1b[44m",
};

function banner(): void {
  const line = "─".repeat(50);
  console.log(`\n${c.cyan}${c.bold}${line}${c.reset}`);
  console.log(`${c.cyan}${c.bold}  Simple Agent  (Claude Agent SDK)${c.reset}`);
  console.log(`${c.cyan}${c.bold}${line}${c.reset}`);
  console.log(`${c.gray}  Working dir: ${process.cwd()}${c.reset}`);
  console.log(`${c.gray}  Type "exit" or Ctrl+C to quit${c.reset}`);
  console.log(`${c.gray}  Type "new" to start a new session${c.reset}`);
  console.log(`${c.cyan}${line}${c.reset}\n`);
}

function formatToolName(name: string): string {
  return `${c.yellow}[${name}]${c.reset}`;
}

function formatToolInput(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length === 0) return "";

  const parts: string[] = [];
  for (const [key, val] of entries) {
    const valStr = typeof val === "string" ? val : JSON.stringify(val);
    const truncated = valStr.length > 80 ? valStr.slice(0, 80) + "…" : valStr;
    parts.push(`${c.gray}  ${key}: ${c.dim}${truncated}${c.reset}`);
  }
  return parts.join("\n");
}

async function runQuery(
  userPrompt: string,
  sessionId: string | undefined,
  cwd: string
): Promise<string | undefined> {
  let newSessionId: string | undefined;
  let hasOutput = false;

  const options: Record<string, unknown> = {
    cwd,
    allowedTools: [
      "Read",
      "Write",
      "Edit",
      "Bash",
      "Glob",
      "Grep",
      "WebSearch",
      "WebFetch",
      "AskUserQuestion",
    ],
    permissionMode: "default",
    model: "claude-opus-4-6",
  };

  if (sessionId) {
    options.resume = sessionId;
  }

  try {
    for await (const message of query({ prompt: userPrompt, options })) {
      const msg = message as Record<string, unknown>;

      // Session init
      if (msg.type === "system" && msg.subtype === "init") {
        newSessionId = msg.session_id as string;
        console.log(
          `${c.gray}Session: ${(newSessionId ?? "").slice(0, 8)}…${c.reset}`
        );
        continue;
      }

      // Final result message
      if ("result" in msg) {
        const result = msg.result as string | null | undefined;
        if (result && result.trim()) {
          if (!hasOutput) process.stdout.write("\n");
          console.log(`\n${c.green}${c.bold}── Result ──${c.reset}`);
          console.log(result);
        }
        const stopReason = msg.stop_reason as string | undefined;
        if (stopReason && stopReason !== "end_turn") {
          console.log(`${c.gray}(stop_reason: ${stopReason})${c.reset}`);
        }
        continue;
      }

      // Assistant messages (content blocks)
      if (msg.type === "assistant") {
        const message = msg.message as
          | { content: Array<Record<string, unknown>> }
          | undefined;
        if (!message?.content) continue;

        for (const block of message.content) {
          if (block.type === "text") {
            const text = block.text as string;
            if (text.trim()) {
              process.stdout.write(text);
              hasOutput = true;
            }
          } else if (block.type === "tool_use") {
            const name = block.name as string;
            const input = block.input;
            process.stdout.write("\n");
            console.log(formatToolName(name));
            const formatted = formatToolInput(input);
            if (formatted) console.log(formatted);
            hasOutput = true;
          }
        }
        continue;
      }

      // Tool result
      if (msg.type === "tool_result") {
        console.log(`${c.green}  ✓${c.reset}`);
        continue;
      }

      // System subtype messages (task progress etc.)
      if (msg.type === "system") {
        const subtype = msg.subtype as string | undefined;
        if (subtype === "task_progress") {
          const progress = msg as Record<string, unknown>;
          const toolCount =
            (progress.cumulative_usage as Record<string, unknown>)
              ?.tool_uses ?? "?";
          process.stdout.write(
            `\r${c.gray}Tools used: ${toolCount}${c.reset}   `
          );
        }
        continue;
      }
    }
  } catch (err) {
    const error = err as Error;
    console.error(`\n${c.red}Error: ${error.message}${c.reset}`);
  }

  process.stdout.write("\n");
  return newSessionId;
}

async function main(): Promise<void> {
  banner();

  const cwd = process.cwd();
  let currentSessionId: string | undefined;

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  // Handle Ctrl+C
  rl.on("SIGINT", () => {
    console.log(`\n${c.gray}Goodbye!${c.reset}\n`);
    rl.close();
    process.exit(0);
  });

  const askQuestion = (prompt: string): Promise<string> =>
    new Promise((resolve) => rl.question(prompt, resolve));

  while (true) {
    const sessionHint = currentSessionId
      ? `${c.gray}[session: ${currentSessionId.slice(0, 6)}…]${c.reset} `
      : "";
    const prompt = `${c.cyan}${c.bold}>${c.reset} ${sessionHint}`;

    let input: string;
    try {
      input = await askQuestion(prompt);
    } catch {
      break;
    }

    input = input.trim();
    if (!input) continue;

    if (input === "exit" || input === "quit") {
      console.log(`\n${c.gray}Goodbye!${c.reset}\n`);
      break;
    }

    if (input === "new") {
      currentSessionId = undefined;
      console.log(`${c.gray}Started new session.${c.reset}\n`);
      continue;
    }

    if (input === "session") {
      if (currentSessionId) {
        console.log(`${c.gray}Current session: ${currentSessionId}${c.reset}\n`);
      } else {
        console.log(`${c.gray}No active session.${c.reset}\n`);
      }
      continue;
    }

    process.stdout.write("\n");

    const returnedSession = await runQuery(input, currentSessionId, cwd);
    if (returnedSession) {
      currentSessionId = returnedSession;
    }

    process.stdout.write("\n");
  }

  rl.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
