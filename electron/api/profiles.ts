import { type ApiConfig, type ApiNormalizeResult, normalizeApiConfigPayload } from "./config";

export type ApiProfileCreateRequest = {
	id?: string;
	name: string;
	config: ApiConfig;
};

export type ApiProfile = {
	id: string;
	name: string;
	config: ApiConfig;
	createdAt: string;
	updatedAt: string;
};

export const API_PROFILE_SCHEMA_VERSION = 1;

const PROFILE_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;

const API_PROFILE_SCHEMA = {
	$schema: "https://json-schema.org/draft/2020-12/schema",
	$id: "https://recordly.local/schemas/api-profile.json",
	title: "Recordly API profile",
	type: "object",
	additionalProperties: false,
	required: ["name", "config"],
	properties: {
		id: {
			type: "string",
			minLength: 1,
			maxLength: 128,
			pattern: "^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$",
		},
		name: {
			type: "string",
			minLength: 1,
			maxLength: 120,
		},
		config: {
			type: "object",
			additionalProperties: false,
			minProperties: 1,
			properties: {
				source: {
					type: "object",
					additionalProperties: false,
					properties: {
						id: { type: "string", minLength: 1 },
						name: { type: "string", minLength: 1 },
						displayId: { type: "string", minLength: 1 },
						type: { enum: ["screen", "window"] },
					},
					anyOf: [
						{ required: ["id"] },
						{ required: ["name"] },
						{ required: ["displayId"] },
					],
				},
				recording: {
					type: "object",
					additionalProperties: false,
					properties: {
						microphoneEnabled: { type: "boolean" },
						microphoneDeviceId: {
							oneOf: [{ type: "string", minLength: 1 }, { type: "null" }],
						},
						systemAudioEnabled: { type: "boolean" },
						countdownDelay: {
							type: "integer",
							minimum: 0,
							maximum: 60,
						},
						recordingsDirectory: { type: "string", minLength: 1 },
					},
				},
				export: {
					type: "object",
					additionalProperties: false,
					properties: {
						outputPath: { type: "string", minLength: 1 },
						encodingMode: { enum: ["fast", "balanced", "quality"] },
						quality: { enum: ["medium", "good", "high", "source"] },
						fps: { enum: [24, 30, 60] },
						includeCaptionSidecar: { type: "boolean" },
					},
				},
			},
		},
	},
} as const;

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

function normalizeProfileId(value: unknown): string {
	const id = normalizeNonEmptyString(value, "id");
	if (!PROFILE_ID_PATTERN.test(id)) {
		throw new Error(
			"id must start with a letter or number and contain only URL-safe characters",
		);
	}
	return id;
}

export function getApiProfileSchema() {
	return API_PROFILE_SCHEMA;
}

export function deriveApiProfileId(name: string): string {
	const slug = name
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9._-]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 128);
	return slug && PROFILE_ID_PATTERN.test(slug) ? slug : `profile-${Date.now()}`;
}

export function normalizeApiProfileCreatePayload(
	value: unknown,
): ApiNormalizeResult<ApiProfileCreateRequest> {
	try {
		if (!isRecord(value)) {
			throw new Error("request body must be an object");
		}

		const name = normalizeNonEmptyString(value.name, "name");
		const normalizedConfig = normalizeApiConfigPayload(value.config);
		if (!normalizedConfig.success) {
			throw new Error(normalizedConfig.error);
		}
		if (Object.keys(normalizedConfig.config).length === 0) {
			throw new Error("config must include source, recording, or export");
		}

		return {
			success: true,
			config: {
				...(value.id !== undefined ? { id: normalizeProfileId(value.id) } : {}),
				name,
				config: normalizedConfig.config,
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
