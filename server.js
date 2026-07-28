import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const mcpServerPath = path.resolve(
  __dirname,
  "../tokyo-data-mcp/dist/index.js"
);

const transport = new StdioClientTransport({
  command: "node",
  args: [mcpServerPath],
});

const mcpClient = new Client({
  name: "tokyo-data-app",
  version: "1.0.0",
});

async function connectMcp() {
  await mcpClient.connect(transport);
  console.log("Tokyo Data MCP connected");
}

app.get("/api/search", async (req, res) => {
  const keyword = req.query.keyword?.trim();
  const page = Number.parseInt(req.query.page, 10) || 1;

  if (!keyword) {
    return res.status(400).json({
      error: "検索キーワードを入力してください。",
    });
  }

  if (page < 1) {
    return res.status(400).json({
      error: "ページ番号が正しくありません。",
    });
  }

  try {
    const result = await mcpClient.callTool({
      name: "search_catalog",
      arguments: {
        query: keyword,
        page,
        pageSize: 10,
      },
    });

    console.log(
      "MCPから返ったページ:",
      result.structuredContent?.data?.page
    );

    res.json(result);
  } catch (error) {
    console.error("検索エラー:", error);

    res.status(500).json({
      error: "東京都オープンデータの検索に失敗しました。",
    });
  }
});

async function startServer() {
  try {
    await connectMcp();

    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("MCP connection failed:", error);
    process.exit(1);
  }
}

startServer();