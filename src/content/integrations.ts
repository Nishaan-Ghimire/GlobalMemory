export const integrations = [
  {
    slug: "chatgpt", name: "ChatGPT", status: "ChatGPT and Claude shared-memory retrieval has been tested in sandbox.",
    summary: "Connect ChatGPT to a GlobalMemory workspace and reuse confirmed preferences and project decisions across accounts and assistants.",
    requirements: "A ChatGPT account with custom remote MCP connections available. Workspace policies and account eligibility can affect access.",
    steps: ["Open ChatGPT Plugins, select the plus button and Add custom MCP server.", "Name the connection GlobalMemory and enter the MCP endpoint below. Select OAuth with automatic registration when available. For a provided public client, use global-memory-chatgpt and leave the client secret empty.", "Sign into GlobalMemory. Choose the same workspace used by your other assistants, optionally restrict to a project, and choose Read only or Read and propose changes.", "Enable the connected plugin in a new chat using @ and ask it to find a known confirmed memory."],
    source: "https://developers.openai.com/plugins/build/auth",
  },
  {
    slug: "claude", name: "Claude", status: "Claude has retrieved confirmed memories originally proposed by ChatGPT in sandbox.",
    summary: "Give Claude access to the same confirmed memories you use in ChatGPT, with a separate connection and permissions you choose.",
    requirements: "A Claude account that offers custom connectors. Organization administrators may restrict connectors or individual tools.",
    steps: ["Open Claude Customize → Connectors → Add custom connector and enter the MCP endpoint below.", "Use automatic OAuth registration when available. If using your own OAuth client, use global-memory-claude with no client secret for the standard Claude callback.", "Sign into GlobalMemory and select your workspace, optional project and permission. Read and propose changes permits memory proposals; Read only prevents writes.", "Enable the connector in a new conversation. Ask Claude to find a confirmed memory and, with write access, propose a new preference."],
    source: "https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp",
  },
  {
    slug: "gemini", name: "Gemini", status: "Server-side OAuth support is ready for testing. A real Gemini account connection has not yet been verified.",
    summary: "Connect an eligible Gemini custom app to GlobalMemory through remote MCP, using the same workspace and permission choices as your other assistants.",
    requirements: "Google currently documents personal Google Accounts, US availability, age 18+, English and Keep Activity enabled for custom apps. Check the current Google guide and your account’s Connected Apps settings; availability may change.",
    steps: ["Open Gemini on the web → Settings → Connected Apps (sometimes under Personal Intelligence). Find Custom apps.", "Add the MCP endpoint below and let Gemini register its OAuth client automatically. If Advanced features asks for a provided client, use the exact callback URI shown there with the client registration form below.", "Complete GlobalMemory sign-in and select your workspace, project and permission. Leave the public client secret empty.", "Select GlobalMemory with @ and search for a known confirmed memory. With write permission, ask Gemini to propose a test preference and review it in GlobalMemory."],
    source: "https://support.google.com/gemini/answer/17209137?hl=en",
  },
  {
    slug: "grok", name: "Grok", status: "Server-side OAuth support is ready for testing. A real Grok account connection has not yet been verified.",
    summary: "Use Grok’s custom MCP connector to retrieve shared GlobalMemory context and propose memories with your approval.",
    requirements: "A Grok account with custom connectors available. Business and Enterprise members may need a team administrator to provision the connector first.",
    steps: ["Open grok.com/connectors → New Connector → Custom and enter the MCP endpoint below.", "Use automatic OAuth registration if offered. If Grok asks for an OAuth client ID, copy the exact redirect URI shown in its setup into the registration form below. Use the resulting public client ID with no client secret.", "Sign into GlobalMemory, select the same workspace as your other assistants, and choose Read only or Read and propose changes.", "Enable the connector in a conversation and retrieve a known confirmed memory. Test a memory proposal separately before using it for everyday context."],
    source: "https://docs.x.ai/grok/connectors",
  },
] as const;
export type AssistantSlug = typeof integrations[number]["slug"];
