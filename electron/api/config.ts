export type ApiSourceSelector = {
	id?: string;
	name?: string;
	displayId?: string;
	type?: "screen" | "window";
};

export type ApiRecordingConfig = {
	microphoneEnabled?: boolean;
	microphoneDeviceId?: string | null;
	systemAudioEnabled?: boolean;
	countdownDelay?: number;
	recordingsDirectory?: string;
};

export type ApiExportConfig = {
	outputPath?: string;
	encodingMode?: "fast" | "balanced" | "quality";
	quality?: "medium" | "good" | "high" | "source";
	fps?: 24 | 30 | 60;
	includeCaptionSidecar?: boolean;
};

export type ApiConfig = {
	source?: ApiSourceSelector;
	recording?: ApiRecordingConfig;
	export?: ApiExportConfig;
};

export type ApiExportRequest = ApiExportConfig & {
	inputPath?: string;
	projectPath?: string;
	webcamInputPath?: string;
};

export type ApiModeConfig = {
	enabled: boolean;
	host: string;
	port: number;
	token: string | null;
};

export type ApiNormalizeResult<T> =
	| { success: true; config: T }
	| { success: false; status: number; error: string };

type ApiModeConfigInput = {
	argv: string[];
	env: Partial<NodeJS.ProcessEnv>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizeNonEmptyString(value: unknown, field: string): string | null {
	if (typeof value !== "string") {
		throw new Error(`${field} must be a string`);
	}
	const trimmed = value.trim();
	if (!trimmed) {
		throw new Error(`${field} must not be empty`);
	}
	return trimmed;
}

function normalizeOptionalBoolean(
	target: Record<string, unknown>,
	source: Record<string, unknown>,
	field: string,
) {
	if (source[field] === undefined) {
		return;
	}
	if (typeof source[field] !== "boolean") {
		throw new Error(`${field} must be a boolean`);
	}
	target[field] = source[field];
}

function parsePort(value: unknown): number {
	if (typeof value !== "string" || value.trim() === "") {
		return 0;
	}
	const parsed = Number.parseInt(value, 10);
	return Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535 ? parsed : 0;
}

export function resolveApiModeConfig({ argv, env }: ApiModeConfigInput): ApiModeConfig {
	const token = env.RECORDLY_API_TOKEN?.trim() || null;
	return {
		enabled: argv.includes("--api") || env.RECORDLY_API === "1",
		host: env.RECORDLY_API_HOST?.trim() || "127.0.0.1",
		port: parsePort(env.RECORDLY_API_PORT),
		token,
	};
}

function normalizeSourceSelector(value: unknown): ApiSourceSelector {
	if (!isRecord(value)) {
		throw new Error("source must be an object");
	}

	const source: ApiSourceSelector = {};
	if (value.id !== undefined) {
		source.id = normalizeNonEmptyString(value.id, "source.id") ?? undefined;
	}
	if (value.name !== undefined) {
		source.name = normalizeNonEmptyString(value.name, "source.name") ?? undefined;
	}
	if (value.displayId !== undefined) {
		source.displayId =
			normalizeNonEmptyString(value.displayId, "source.displayId") ?? undefined;
	}
	if (value.type !== undefined) {
		if (value.type !== "screen" && value.type !== "window") {
			throw new Error("source.type must be screen or window");
		}
		source.type = value.type;
	}

	if (!source.id && !source.name && !source.displayId) {
		throw new Error("source requires id, name, or displayId");
	}

	return source;
}

function normalizeRecordingConfig(value: unknown): ApiRecordingConfig {
	if (!isRecord(value)) {
		throw new Error("recording must be an object");
	}

	const recording: ApiRecordingConfig = {};
	normalizeOptionalBoolean(recording as Record<string, unknown>, value, "microphoneEnabled");
	normalizeOptionalBoolean(recording as Record<string, unknown>, value, "systemAudioEnabled");

	if (value.microphoneDeviceId !== undefined) {
		if (value.microphoneDeviceId === null) {
			recording.microphoneDeviceId = null;
		} else {
			recording.microphoneDeviceId =
				normalizeNonEmptyString(value.microphoneDeviceId, "microphoneDeviceId") ??
				undefined;
		}
	}

	if (value.countdownDelay !== undefined) {
		if (
			typeof value.countdownDelay !== "number" ||
			!Number.isInteger(value.countdownDelay) ||
			value.countdownDelay < 0 ||
			value.countdownDelay > 60
		) {
			throw new Error("countdownDelay must be an integer from 0 to 60");
		}
		recording.countdownDelay = value.countdownDelay;
	}

	if (value.recordingsDirectory !== undefined) {
		recording.recordingsDirectory =
			normalizeNonEmptyString(value.recordingsDirectory, "recordingsDirectory") ?? undefined;
	}

	return recording;
}

function normalizeExportConfig(value: unknown): ApiExportConfig {
	if (!isRecord(value)) {
		throw new Error("export must be an object");
	}

	const config: ApiExportConfig = {};
	if (value.outputPath !== undefined) {
		config.outputPath = normalizeNonEmptyString(value.outputPath, "outputPath") ?? undefined;
	}
	if (value.encodingMode !== undefined) {
		if (
			value.encodingMode !== "fast" &&
			value.encodingMode !== "balanced" &&
			value.encodingMode !== "quality"
		) {
			throw new Error("encodingMode must be fast, balanced, or quality");
		}
		config.encodingMode = value.encodingMode;
	}
	if (value.quality !== undefined) {
		if (
			value.quality !== "medium" &&
			value.quality !== "good" &&
			value.quality !== "high" &&
			value.quality !== "source"
		) {
			throw new Error("quality must be medium, good, high, or source");
		}
		config.quality = value.quality;
	}
	if (value.fps !== undefined) {
		if (value.fps !== 24 && value.fps !== 30 && value.fps !== 60) {
			throw new Error("fps must be 24, 30, or 60");
		}
		config.fps = value.fps;
	}
	normalizeOptionalBoolean(config as Record<string, unknown>, value, "includeCaptionSidecar");
	return config;
}

export function normalizeApiConfigPayload(value: unknown): ApiNormalizeResult<ApiConfig> {
	try {
		if (!isRecord(value)) {
			throw new Error("request body must be an object");
		}

		const config: ApiConfig = {};
		if (value.source !== undefined) {
			config.source = normalizeSourceSelector(value.source);
		}
		if (value.recording !== undefined) {
			config.recording = normalizeRecordingConfig(value.recording);
		}
		if (value.export !== undefined) {
			config.export = normalizeExportConfig(value.export);
		}

		return { success: true, config };
	} catch (error) {
		return {
			success: false,
			status: 400,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export function normalizeApiExportRequest(value: unknown): ApiNormalizeResult<ApiExportRequest> {
	try {
		if (!isRecord(value)) {
			throw new Error("request body must be an object");
		}

		const config = normalizeExportConfig(value) as ApiExportRequest;
		if (value.inputPath !== undefined) {
			config.inputPath = normalizeNonEmptyString(value.inputPath, "inputPath") ?? undefined;
		}
		if (value.projectPath !== undefined) {
			config.projectPath =
				normalizeNonEmptyString(value.projectPath, "projectPath") ?? undefined;
		}
		if (value.webcamInputPath !== undefined) {
			config.webcamInputPath =
				normalizeNonEmptyString(value.webcamInputPath, "webcamInputPath") ?? undefined;
		}
		if (!config.inputPath && !config.projectPath) {
			throw new Error("export requires inputPath or projectPath");
		}
		if (!config.outputPath) {
			throw new Error("export requires outputPath");
		}

		return { success: true, config };
	} catch (error) {
		return {
			success: false,
			status: 400,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

function normalizeComparable(value: unknown) {
	return typeof value === "string" ? value.trim().replace(/\s+/g, " ").toLowerCase() : "";
}

export function resolveApiSourceSelector<T extends Record<string, unknown>>(
	sources: T[],
	selector: ApiSourceSelector,
): T | null {
	if (selector.id) {
		const byId = sources.find((source) => source.id === selector.id);
		if (byId) {
			return byId;
		}
	}

	if (selector.displayId) {
		const byDisplay = sources.find((source) => {
			const sourceType = source.sourceType;
			return (
				String(source.display_id ?? "") === selector.displayId &&
				(!selector.type || sourceType === selector.type)
			);
		});
		if (byDisplay) {
			return byDisplay;
		}
	}

	if (selector.name) {
		const wantedName = normalizeComparable(selector.name);
		const byName = sources.find((source) => normalizeComparable(source.name) === wantedName);
		if (byName) {
			return byName;
		}
	}

	return null;
}
