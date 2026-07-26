import "dotenv-defaults/config";
import * as http from 'http';
import { main, DEFAULT_FORM_DATA, RunInProgressError } from './main';
import { startScheduler } from './scheduler';
import type { RegistrationData } from './agent/loop';

const PORT = Number(process.env.PORT) || 3000;

function readBody(req: http.IncomingMessage): Promise<string> {
	return new Promise((resolve, reject) => {
		let data = '';
		req.on('data', (chunk) => (data += chunk));
		req.on('end', () => resolve(data));
		req.on('error', reject);
	});
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
	res.writeHead(status, { 'Content-Type': 'application/json' });
	res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
	if (req.method !== 'POST' || req.url !== '/run') {
		sendJson(res, 404, { error: 'Not found. POST /run to trigger the workflow.' });
		return;
	}

	let info: Partial<RegistrationData> = {};
	try {
		const body = await readBody(req);
		if (body) {
			info = JSON.parse(body);
		}
	} catch {
		sendJson(res, 400, { error: 'Invalid JSON body' });
		return;
	}

	const formData: RegistrationData = { ...DEFAULT_FORM_DATA, ...info };

	try {
		const result = await main(formData);
		if (!result.submitted) {
			sendJson(res, 500, {
				error: `Registration was not submitted (finishReason: ${result.finishReason})`,
				text: result.text,
			});
			return;
		}
		sendJson(res, 200, { text: result.text });
	} catch (error) {
		if (error instanceof RunInProgressError) {
			sendJson(res, 409, { error: error.message });
			return;
		}
		const message = error instanceof Error ? error.message : String(error);
		sendJson(res, 500, { error: message });
	}
});

server.listen(PORT, () => {
	console.log(`Server listening on port ${PORT}`);
	startScheduler();
});
