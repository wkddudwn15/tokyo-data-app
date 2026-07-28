import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 8080;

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

app.post("/api/idea-search", async (req, res) => {
  const rawKeywords = req.body.keywords;

  if (!Array.isArray(rawKeywords) || rawKeywords.length === 0) {
    return res.status(400).json({
      error: "検索キーワードがありません。",
    });
  }

  const keywords = [
    ...new Set(
      rawKeywords
        .map((keyword) => String(keyword).trim())
        .filter(Boolean)
    ),
  ];

  if (keywords.length === 0) {
    return res.status(400).json({
      error: "有効な検索キーワードがありません。",
    });
  }

  try {
    const searchResults = await Promise.all(
      keywords.map(async (keyword) => {
        const result = await mcpClient.callTool({
          name: "search_catalog",
          arguments: {
            query: keyword,
            page: 1,
            pageSize: 10,
          },
        });

        return {
          keyword,
          items:
            result.structuredContent?.data?.items ?? [],
        };
      })
    );

    const mergedItems = new Map();

    searchResults.forEach(({ keyword, items }) => {
      items.forEach((item) => {
        const uniqueKey =
          item.catalog_url ||
          `${item.title}-${item.organization}`;

        if (!mergedItems.has(uniqueKey)) {
          mergedItems.set(uniqueKey, {
            ...item,
            matched_keywords: [keyword],
            match_count: 1,
          });

          return;
        }

        const existingItem = mergedItems.get(uniqueKey);

        if (!existingItem.matched_keywords.includes(keyword)) {
          existingItem.matched_keywords.push(keyword);
          existingItem.match_count += 1;
        }
      });
    });

    const items = [...mergedItems.values()].sort((a, b) => {
      if (b.match_count !== a.match_count) {
        return b.match_count - a.match_count;
      }

      const dateA = new Date(a.metadata_modified || 0).getTime();
      const dateB = new Date(b.metadata_modified || 0).getTime();

      return dateB - dateA;
    });

    res.json({
      keywords,
      items,
      total: items.length,
    });
  } catch (error) {
    console.error("アイデア検索エラー:", error);

    res.status(500).json({
      error: "関連データの検索に失敗しました。",
    });
  }
});

async function startServer() {
  try {
    await connectMcp();

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("MCP connection failed:", error);
    process.exit(1);
  }
}

startServer();