import { main, DEFAULT_FORM_DATA, RunInProgressError } from './main';

export function startScheduler(intervalMs = 5 * 60 * 1000): NodeJS.Timeout {
	console.log(`Scheduler started: running the workflow every ${intervalMs / 1000}s`);
	return setInterval(() => {
		main(DEFAULT_FORM_DATA).catch((error) => {
			if (error instanceof RunInProgressError) {
				console.log('Scheduled run skipped: a run is already in progress');
				return;
			}
			console.error('Scheduled run failed:', error);
		});
	}, intervalMs);
}
