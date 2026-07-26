
import { createHash } from "crypto";
import { createSession } from "./session";
import { runRegistrationAgent, RegistrationData } from "./agent/loop";
import { startDummySite, DummySite } from "./dummy-site/server";

export const DEFAULT_FORM_DATA: RegistrationData = {
	fullName: "Ada Lovelace",
	email: "ada@example.com",
	ticketType: "VIP",
	organization: "Analytical Engines Inc.",

	preferredTrack: "Engineering",
	workshop: "Hands-on AI",

	dietaryRestrictions: "Vegetarian",
	accessibilityNeeds: "None"
};

// The demo form is served locally rather than hosted, but every caller
// (CLI, API, scheduler) hits the same running instance instead of each
// spinning up its own server on a random port.
let dummySitePromise: Promise<DummySite> | null = null;
function getDummySite(): Promise<DummySite> {
	if (!dummySitePromise) {
		dummySitePromise = startDummySite();
	}
	return dummySitePromise;
}

// One-shot callers (the CLI entrypoint) need to tear this down themselves
// once they're done, since a listening HTTP server otherwise keeps the
// Node process alive indefinitely. Long-running callers (the API server)
// just never call this.
export async function stopDummySite(): Promise<void> {
	if (!dummySitePromise) return;
	const site = await dummySitePromise;
	dummySitePromise = null;
	await site.close();
}

// Raw, unguarded steps: create a chromium session, run the agent, close the
// browser. No concurrency protection — callers that can fire concurrently
// with another trigger (the API, the scheduler) should go through `main`.
export async function runWorkflow(formData: RegistrationData = DEFAULT_FORM_DATA) {
	const site = await getDummySite();
	// This will automatically create a chromium instance, connect, and navigate to the given url.
	// You are given a playwright page back.
	const page = await createSession(site.url);

	console.log("running agent to fill out the registration form...");
	try {
		const response = await runRegistrationAgent(page, formData);
		console.log(response.text);
		return response;
	} finally {
		await page.context().browser()?.close();
	}
}

export class RunInProgressError extends Error {
	constructor() {
		super("A run with this exact form data is already in progress");
		this.name = "RunInProgressError";
	}
}

// Deterministic hash of the form payload — sorting keys first means two
// requests with identically-valued fields hash the same regardless of the
// order they were sent/constructed in.
function hashFormData(formData: RegistrationData): string {
	const values = formData as unknown as Record<string, unknown>;
	const sorted = Object.keys(values)
		.sort()
		.reduce<Record<string, unknown>>((acc, key) => {
			acc[key] = values[key];
			return acc;
		}, {});
	return createHash("sha256").update(JSON.stringify(sorted)).digest("hex");
}

const runningHashes = new Set<string>();

// The public entrypoint — every caller (CLI, API, scheduler) goes through
// this. The lock is keyed by a hash of the form data rather than a single
// global flag, so distinct submissions (different attendees) run
// concurrently, each in its own Playwright browser, while an exact
// duplicate of a run that's still in flight is rejected.
export async function main(formData: RegistrationData = DEFAULT_FORM_DATA) {
	const hash = hashFormData(formData);
	if (runningHashes.has(hash)) {
		throw new RunInProgressError();
	}
	runningHashes.add(hash);
	try {
		return await runWorkflow(formData);
	} finally {
		runningHashes.delete(hash);
	}
}
