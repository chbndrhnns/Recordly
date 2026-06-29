export type ApiJobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export type ApiJob = {
	id: string;
	kind: string;
	status: ApiJobStatus;
	createdAt: string;
	updatedAt: string;
	result?: unknown;
	error?: string;
};

export type ApiJobStore = ReturnType<typeof createApiJobStore>;

function nowIso() {
	return new Date().toISOString();
}

export function createApiJobStore({
	idPrefix = "job",
	maxJobs = 100,
}: {
	idPrefix?: string;
	maxJobs?: number;
} = {}) {
	let nextId = 1;
	const jobs = new Map<string, ApiJob>();

	function remember(job: ApiJob) {
		jobs.set(job.id, job);
		while (jobs.size > maxJobs) {
			const oldest = jobs.keys().next().value;
			if (!oldest) {
				break;
			}
			jobs.delete(oldest);
		}
		return job;
	}

	function update(id: string, patch: Partial<ApiJob>) {
		const existing = jobs.get(id);
		if (!existing) {
			return null;
		}
		const next = {
			...existing,
			...patch,
			updatedAt: nowIso(),
		};
		jobs.set(id, next);
		return next;
	}

	return {
		create(kind: string) {
			const createdAt = nowIso();
			return remember({
				id: `${idPrefix}-${nextId++}`,
				kind,
				status: "queued",
				createdAt,
				updatedAt: createdAt,
			});
		},
		get(id: string) {
			return jobs.get(id) ?? null;
		},
		list() {
			return [...jobs.values()];
		},
		markRunning(id: string) {
			return update(id, { status: "running" });
		},
		markSucceeded(id: string, result?: unknown) {
			return update(id, { status: "succeeded", result, error: undefined });
		},
		markFailed(id: string, error: unknown) {
			return update(id, {
				status: "failed",
				error: error instanceof Error ? error.message : String(error),
			});
		},
		markCancelled(id: string, reason = "cancelled") {
			return update(id, { status: "cancelled", error: reason });
		},
	};
}
