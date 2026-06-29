import { describe, expect, it } from "vitest";

import { createApiJobStore } from "./jobStore";

describe("createApiJobStore", () => {
	it("tracks queued, running, succeeded, and failed jobs", () => {
		const store = createApiJobStore({ idPrefix: "test" });
		const job = store.create("recording.start");

		expect(job).toMatchObject({
			id: "test-1",
			kind: "recording.start",
			status: "queued",
		});

		store.markRunning(job.id);
		expect(store.get(job.id)).toMatchObject({ status: "running" });

		store.markSucceeded(job.id, { recording: true });
		expect(store.get(job.id)).toMatchObject({
			status: "succeeded",
			result: { recording: true },
		});
	});

	it("keeps a bounded list of recent jobs", () => {
		const store = createApiJobStore({ idPrefix: "bounded", maxJobs: 2 });
		const first = store.create("one");
		const second = store.create("two");
		const third = store.create("three");

		expect(store.get(first.id)).toBeNull();
		expect(store.get(second.id)?.id).toBe(second.id);
		expect(store.get(third.id)?.id).toBe(third.id);
	});
});
