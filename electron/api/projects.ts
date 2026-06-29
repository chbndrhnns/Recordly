import type { ApiNormalizeResult } from "./config";

export type ApiProjectSaveRequest = {
	path?: string;
	project?: unknown;
	thumbnailDataUrl?: string | null;
};

export type ApiProjectLoadRequest = {
	path: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizeNonEmptyString(value: unknown, field: string): string {
	if (typeof value !== "string") {
		throw new Error(`${field} must be a string`);
	}
	const trimmed = value.trim();
	if (!trimmed) {
		throw new Error(`${field} must not be empty`);
	}
	return trimmed;
}

function normalizeOptionalProject(value: unknown) {
	if (value === undefined) {
		return undefined;
	}
	if (!isRecord(value)) {
		throw new Error("project must be an object");
	}
	if (typeof value.version !== "number" || !Number.isFinite(value.version)) {
		throw new Error("project.version must be a number");
	}
	if (value.projectId !== undefined && typeof value.projectId !== "string") {
		throw new Error("project.projectId must be a string");
	}
	if (typeof value.videoPath !== "string" || value.videoPath.trim().length === 0) {
		throw new Error("project.videoPath must be a non-empty string");
	}
	if (!isRecord(value.editor)) {
		throw new Error("project.editor must be an object");
	}
	return value;
}

function normalizeOptionalThumbnailDataUrl(value: unknown) {
	if (value === undefined) {
		return undefined;
	}
	if (value === null) {
		return null;
	}
	if (typeof value === "string" && /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(value)) {
		return value;
	}
	throw new Error("thumbnailDataUrl must be a PNG data URL or null");
}

export function normalizeApiProjectSavePayload(
	value: unknown,
): ApiNormalizeResult<ApiProjectSaveRequest> {
	try {
		if (!isRecord(value)) {
			throw new Error("request body must be an object");
		}

		return {
			success: true,
			config: {
				...(value.path !== undefined
					? { path: normalizeNonEmptyString(value.path, "path") }
					: {}),
				...(value.project !== undefined
					? { project: normalizeOptionalProject(value.project) }
					: {}),
				...(value.thumbnailDataUrl !== undefined
					? {
							thumbnailDataUrl: normalizeOptionalThumbnailDataUrl(
								value.thumbnailDataUrl,
							),
						}
					: {}),
			},
		};
	} catch (error) {
		return {
			success: false,
			status: 400,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export function normalizeApiProjectLoadPayload(
	value: unknown,
): ApiNormalizeResult<ApiProjectLoadRequest> {
	try {
		if (!isRecord(value)) {
			throw new Error("request body must be an object");
		}
		return {
			success: true,
			config: {
				path: normalizeNonEmptyString(value.path, "path"),
			},
		};
	} catch (error) {
		return {
			success: false,
			status: 400,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}
