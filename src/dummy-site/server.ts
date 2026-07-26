import * as http from "http";
import * as fs from "fs";
import * as path from "path";

const HTML_PATH = path.join(__dirname, "index.html");

export interface DummySite {
    url: string;
    close: () => Promise<void>;
}

// Serves the single-page demo form so the agent has a real URL to navigate
// to (matching how the production workflow points at a hosted form), rather
// than reasoning about a file:// path.
export async function startDummySite(port = 0): Promise<DummySite> {
    const html = fs.readFileSync(HTML_PATH, "utf-8");

    const server = http.createServer((req, res) => {
        if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
            res.writeHead(200, { "Content-Type": "text/html" });
            res.end(html);
            return;
        }
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
    });

    await new Promise<void>((resolve) => server.listen(port, resolve));
    const address = server.address();
    const boundPort = typeof address === "object" && address ? address.port : port;

    return {
        url: `http://localhost:${boundPort}/`,
        close: () => new Promise<void>((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
        }),
    };
}
