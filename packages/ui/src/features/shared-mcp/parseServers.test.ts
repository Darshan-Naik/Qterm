import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseServers } from "./parseServers.ts";

const stdio = (command: string, args: string[] = [], env: Record<string, string> = {}) => ({ type: "stdio", command, args, env });
const http = (url: string, headers: Record<string, string> = {}) => ({ type: "http", url, headers });
const sse = (url: string, headers: Record<string, string> = {}) => ({ type: "sse", url, headers });

/** The one server in it, and nothing wrong with it. */
function one(text: string) {
  const { servers, problem } = parseServers(text);
  assert.equal(problem, "", text);
  assert.equal(servers.length, 1, text);
  return servers[0];
}
const configs = (text: string) => parseServers(text).servers.map((s) => [s.name, s.config]);
const names = (text: string) => parseServers(text).servers.map((s) => s.name);

describe("an address", () => {
  it("is a server named after its site", () => {
    assert.deepEqual(one("  https://mcp.sentry.dev/mcp\n"), { name: "sentry", config: http("https://mcp.sentry.dev/mcp"), required: [] });
    assert.equal(one("https://api.githubcopilot.com/mcp/").name, "githubcopilot");
    assert.equal(one("http://127.0.0.1:3845/mcp").name, "local");
  });
  it("is of the older kind when it ends in sse", () => {
    assert.deepEqual(one("https://mcp.linear.app/sse").config, sse("https://mcp.linear.app/sse"));
    assert.equal(one("https://example.com/assets").config.type, "http");
  });
  it("gets the start it was pasted without", () => {
    assert.equal(one("mcp.sentry.dev/mcp").config.url, "https://mcp.sentry.dev/mcp");
    assert.equal(one("localhost:3000/mcp").config.url, "http://localhost:3000/mcp");
  });
  it("may come with others, a line each", () => {
    assert.deepEqual(names("https://a.example.com/mcp\n\nhttps://a.example.com/other"), ["a", "a-2"]);
  });
});

describe("a start command", () => {
  it("is split into its words, quotes and all", () => {
    assert.deepEqual(one(`npx -y @modelcontextprotocol/server-filesystem "/Users/me/My Files" 'a b'`), {
      name: "filesystem",
      config: stdio("npx", ["-y", "@modelcontextprotocol/server-filesystem", "/Users/me/My Files", "a b"]),
      required: [],
    });
  });
  it("keeps the variables before it", () => {
    assert.deepEqual(one("API_KEY=a=b LOG='x y' uvx mcp-server-git").config, stdio("uvx", ["mcp-server-git"], { API_KEY: "a=b", LOG: "x y" }));
    assert.deepEqual(one("env A=1 node server.js").config, stdio("node", ["server.js"], { A: "1" }));
  });
  it("may go on over several lines, or carry its prompt", () => {
    assert.deepEqual(one("$ docker run -i --rm \\\n  -e TOKEN \\\n  ghcr.io/github/github-mcp-server").config.args, [
      "run", "-i", "--rm", "-e", "TOKEN", "ghcr.io/github/github-mcp-server",
    ]);
  });
  it("is named after what it runs", () => {
    const named: [string, string][] = [
      ["npx -y @modelcontextprotocol/server-everything", "everything"],
      ["npx -y @upstash/context7-mcp@latest", "context7"],
      ["npx @playwright/mcp@latest", "playwright"],
      ["docker run -i --rm -e TOKEN ghcr.io/github/github-mcp-server", "github"],
      ["uvx --from git+https://github.com/oraios/serena serena start-mcp-server", "serena"],
      ["python -m mcp_server_fetch", "fetch"],
      ["node /Users/me/weather/dist/index.js", "weather"],
      ["npx -y mcp-remote https://mcp.atlassian.com/v1/sse", "atlassian"],
      ["/opt/homebrew/bin/my-server --stdio", "my"],
    ];
    for (const [command, name] of named) assert.equal(one(command).name, name, command);
  });
});

describe("a settings block", () => {
  const github = { command: "npx", args: ["-y", "server-github"], env: { TOKEN: "x", PORT: 3000, ON: true } };
  const read = [["github", stdio("npx", ["-y", "server-github"], { TOKEN: "x", PORT: "3000", ON: "true" })]];

  it("is read by any app's name for it, or none", () => {
    for (const block of [{ mcpServers: { github } }, { servers: { github } }, { inputs: [], servers: { github } }, { mcp: { servers: { github } } }, { mcp: { github } }, { github }]) {
      assert.deepEqual(configs(JSON.stringify(block, null, 2)), read);
    }
  });
  it("may be a piece out of the middle of a file", () => {
    assert.deepEqual(configs(`"mcpServers": ${JSON.stringify({ github })},`), read);
    assert.deepEqual(configs(`"github": ${JSON.stringify(github)}`), read);
  });
  it("may be one server without a name", () => {
    assert.deepEqual(configs(JSON.stringify(github)), [["github", read[0][1]]]);
    assert.equal(one(`{"name":"mine","url":"https://x.dev/mcp"}`).name, "mine");
  });
  it("may have comments, commas at the end and a fence around it", () => {
    const text = `\`\`\`json
{
  // the docs one
  "mcpServers": {
    "docs": { "url": "https://docs.dev/mcp//x", /* key */ "headers": { "X-Key": "a, }", }, },
  },
}
\`\`\``;
    assert.deepEqual(configs(text), [["docs", http("https://docs.dev/mcp//x", { "X-Key": "a, }" })]]);
  });
  it("knows the kinds of address", () => {
    const text = JSON.stringify({
      mcpServers: {
        a: { type: "sse", url: "https://a.dev/x" },
        b: { type: "streamable-http", url: "https://b.dev/sse" },
        c: { httpUrl: "https://c.dev/sse" },
        d: { serverUrl: "https://d.dev/sse" },
      },
    });
    assert.deepEqual(parseServers(text).servers.map((s) => s.config.type), ["sse", "http", "http", "sse"]);
  });
  it("reads a command given as a list, or as one line", () => {
    assert.deepEqual(one(`{"mcp":{"x":{"type":"local","command":["bun","x","thing"],"environment":{"A":"1"}}}}`).config, stdio("bun", ["x", "thing"], { A: "1" }));
    assert.deepEqual(one(`{"x":{"command":"npx -y thing"}}`).config, stdio("npx", ["-y", "thing"]));
    assert.deepEqual(one(`{"x":{"command":"/Applications/My App/run"}}`).config, stdio("/Applications/My App/run"));
  });
  it("leaves empty what the other app would ask for", () => {
    const { config, required } = one(`{"servers":{"gh":{"url":"https://gh.dev/mcp","headers":{"Authorization":"Bearer \${input:token}"}}}}`);
    assert.deepEqual(config.headers, { Authorization: "" });
    assert.deepEqual(required, ["Authorization"]);
  });
  it("keeps the good ones beside a bad one", () => {
    const { servers, problem } = parseServers(`{"mcpServers":{"ok":{"command":"x"},"broken":{"args":[]}}}`);
    assert.deepEqual(servers.map((s) => s.name), ["ok"]);
    assert.equal(problem, "broken has no command or url.");
  });
});

describe("a TOML block", () => {
  it("is read with its tables, lists and comments", () => {
    const text = `
model = "x" # not about servers

[mcp_servers.github]
command = "npx"
args = [
  "-y", # yes
  'C:\\tools\\server',
]
startup_timeout_sec = 20

[mcp_servers.github.env]
TOKEN = "a\\"b"

[mcp_servers."my docs"]
url = "https://docs.dev/mcp"
bearer_token_env_var = "DOCS_TOKEN"
http_headers = { "X-Region" = "eu", X-Two = "2" }
`;
    const { servers, problem } = parseServers(text);
    assert.equal(problem, "");
    assert.deepEqual(servers, [
      { name: "github", config: stdio("npx", ["-y", "C:\\tools\\server"], { TOKEN: 'a"b' }), required: [] },
      { name: "my docs", config: http("https://docs.dev/mcp", { "X-Region": "eu", "X-Two": "2", Authorization: "" }), required: ["Authorization"] },
    ]);
  });
  it("is read in its shorter forms", () => {
    assert.deepEqual(configs(`mcp_servers.a = { command = "x", args = ["1"] }`), [["a", stdio("x", ["1"])]]);
    assert.deepEqual(configs(`[mcp_servers]\na = { url = "https://a.dev/mcp" }`), [["a", http("https://a.dev/mcp")]]);
  });
  it("says where it is broken", () => {
    assert.equal(parseServers(`[mcp_servers.a]\ncommand = "npx`).problem, "This block couldn't be read: A quote is never closed on line 2.");
    assert.equal(parseServers(`[mcp_servers.a]\ncommand = npx`).problem, "This block couldn't be read: A value needs quotes on line 2.");
  });
});

describe("a line that adds a server to an agent", () => {
  it("is read with the command after the dashes", () => {
    assert.deepEqual(configs(`claude mcp add airtable -e AIRTABLE_API_KEY=key --scope user -- npx -y airtable-mcp-server --env x`), [
      ["airtable", stdio("npx", ["-y", "airtable-mcp-server", "--env", "x"], { AIRTABLE_API_KEY: "key" })],
    ]);
  });
  it("is read without the dashes, the program keeping its own flags", () => {
    assert.deepEqual(configs(`claude mcp add context7 npx -y @upstash/context7-mcp -e notours`), [
      ["context7", stdio("npx", ["-y", "@upstash/context7-mcp", "-e", "notours"])],
    ]);
  });
  it("takes variables in every way they are given", () => {
    const env = { A: "1", B: "two words", C: "x=y" };
    for (const flags of [`-e A=1 -e "B=two words" -e C=x=y`, `--env A=1 'B=two words' C=x=y`, `--env=A=1 --env="B=two words" --env C=x=y`]) {
      assert.deepEqual(one(`claude mcp add ${flags} -- thing run`).config.env, env, flags);
      assert.deepEqual(one(`claude mcp add thing ${flags} -- run`), { name: "thing", config: stdio("run", [], env), required: [] }, flags);
    }
  });
  it("takes an address, with its kind and headers before or after", () => {
    assert.deepEqual(configs(`claude mcp add --transport http github https://api.dev/mcp/ --header "Authorization: Bearer a:b"`), [
      ["github", http("https://api.dev/mcp/", { Authorization: "Bearer a:b" })],
    ]);
    assert.deepEqual(configs(`claude mcp add -t sse -H "X-Key: 1" -H 'Y-Key: 2' linear https://linear.dev/x`), [
      ["linear", sse("https://linear.dev/x", { "X-Key": "1", "Y-Key": "2" })],
    ]);
  });
  it("reads the other agents' ways", () => {
    assert.deepEqual(configs(`codex mcp add docs --env A=1 -- npx -y docs`), [["docs", stdio("npx", ["-y", "docs"], { A: "1" })]]);
    const { config, required } = one(`codex mcp add gh --url https://gh.dev/mcp --bearer-token-env-var GH`);
    assert.deepEqual(config, http("https://gh.dev/mcp", { Authorization: "" }));
    assert.deepEqual(required, ["Authorization"]);
    assert.deepEqual(configs(`gemini mcp add --trust -s user thing python server.py`), [["thing", stdio("python", ["server.py"])]]);
  });
  it("reads the ones that carry JSON", () => {
    assert.deepEqual(configs(`claude mcp add-json weather '{"type":"stdio","command":"weather","args":["a b"]}'`), [["weather", stdio("weather", ["a b"])]]);
    assert.deepEqual(configs(`code --add-mcp '{"name":"x","command":"y"}'`), [["x", stdio("y")]]);
  });
  it("may come with others, and over several lines", () => {
    assert.deepEqual(names(`# all of them\nclaude mcp add a -- x\n$ claude mcp add \\\n  b \\\n  -- y\ncodex mcp add a -- z`), ["a", "b", "a-2"]);
  });
});

describe("what can't be read", () => {
  it("is nothing for nothing", () => {
    assert.deepEqual(parseServers(" \n "), { servers: [], problem: "" });
  });
  it("says what to do", () => {
    const said: [string, RegExp][] = [
      [`{"mcpServers": {`, /incomplete/],
      [`{}`, /no server/],
      [`{"mcpServers":{}}`, /no servers/],
      [`{"a":1}`, /no server/],
      [`[1,2]`, /whole block/],
      [`npx "unclosed`, /quote/],
      [`npm install -g thing`, /only installs/],
      [`git clone https://x.dev/y`, /only downloads/],
      [`cd x\nnpm start`, /several commands/],
      [`ws://x.dev/mcp`, /https:\/\//],
      [`https://x.dev/mcp Authorization`, /no spaces/],
      [`claude mcp add`, /name/],
      [`claude mcp add thing`, /no command or address for “thing”/],
      [`claude mcp add thing -e`, /-e has nothing/],
      [`claude mcp add thing -e KEY -- x`, /name and a value/],
      [`claude mcp add thing -t http npx`, /isn't an address/],
      [`A=1`, /no command/],
      [`# note`, /comment/],
    ];
    for (const [text, what] of said) {
      const { servers, problem } = parseServers(text);
      assert.match(problem, what, text);
      assert.equal(servers.length, 0, text);
    }
  });
  it("never throws, however it is cut off", () => {
    const whole = [
      `{"mcpServers":{"a":{"command":"x","args":["1"],"env":{"A":"\\u0041"}}, // c\n}}`,
      `[mcp_servers."a b".env]\nA = "\\u0041"\nB = [1, [2], {x = '3'}]\n[[mcp_servers.a]]\nC = """x\ny"""`,
      `claude mcp add --env=A=1 -H "X: 1" name -- npx "a\\"b" 'c'`,
      `claude mcp add-json a '{"command":"x"}'`,
      `https://[::1]:80/mcp`,
    ];
    for (const text of whole) {
      for (let i = 0; i <= text.length; i++) {
        assert.doesNotThrow(() => parseServers(text.slice(0, i)));
        assert.doesNotThrow(() => parseServers(text.slice(i)));
      }
    }
    for (const text of ["[mcp_servers]\na.b.c=1\na=2\n[mcp_servers.a.b.c.d]", `{"__proto__":{"command":"x"}}`, `{"mcpServers":[1]}`, `null`, `"`, "```", "--", "mcp add --"]) {
      assert.doesNotThrow(() => parseServers(text), text);
    }
  });
});
