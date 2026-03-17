import { query } from "@anthropic-ai/claude-agent-sdk";
import * as readline from "readline";

async function runQuery(
  userPrompt: string,
  sessionId: string | undefined,
  cwd: string
): Promise<string | undefined> {
  let newSessionId: string | undefined;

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

      if (msg.type === "system" && msg.subtype === "init") {
        newSessionId = msg.session_id as string;
        continue;
      }

      if ("result" in msg) {
        const result = msg.result as string | null | undefined;
        if (result?.trim()) console.log(result);
        continue;
      }

      if (msg.type === "assistant") {
        const m = msg.message as { content: Array<Record<string, unknown>> } | undefined;
        if (!m?.content) continue;
        for (const block of m.content) {
          if (block.type === "text") {
            const text = block.text as string;
            if (text.trim()) process.stdout.write(text);
          }
        }
        continue;
      }
    }
  } catch (err) {
    console.error((err as Error).message);
  }

  process.stdout.write("\n");
  return newSessionId;
}

async function main(): Promise<void> {
  const cwd = process.cwd();
  let currentSessionId: string | undefined;

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  rl.on("SIGINT", () => {
    rl.close();
    process.exit(0);
  });

  const ask = (prompt: string): Promise<string> =>
    new Promise((resolve) => rl.question(prompt, resolve));

  while (true) {
    let input: string;
    try {
      input = await ask("> ");
    } catch {
      break;
    }

    input = input.trim();
    if (!input) continue;

    if (input === "exit" || input === "quit") break;

    if (input === "new") {
      currentSessionId = undefined;
      continue;
    }

    const returnedSession = await runQuery(input, currentSessionId, cwd);
    if (returnedSession) {
      currentSessionId = returnedSession;
    }
  }

  rl.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
