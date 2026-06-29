import type { ApiNormalizeResult } from "./config";

export type ApiZoomDepth = 1 | 2 | 3 | 4 | 5 | 6;
export type ApiZoomMode = "auto" | "manual";
export type ApiZoomTransitionEasing = "recordly" | "glide" | "smooth" | "snappy" | "linear";
export type ApiCaptionAnimation = "none" | "fade" | "rise" | "pop";

export type ApiZoomRegion = {
	id: string;
	startMs: number;
	endMs: number;
	depth: ApiZoomDepth;
	focus: {
		cx: number;
		cy: number;
	};
	mode?: ApiZoomMode;
};

export type ApiZoomRegionPatch = Partial<Omit<ApiZoomRegion, "id">>;

export type ApiZoomSettings = {
	connectZooms?: boolean;
	zoomSmoothness?: number;
	zoomMotionBlur?: number;
	zoomTemporalMotionBlur?: number;
	zoomInDurationMs?: number;
	zoomInOverlapMs?: number;
	zoomOutDurationMs?: number;
	connectedZoomGapMs?: number;
	connectedZoomDurationMs?: number;
	zoomInEasing?: ApiZoomTransitionEasing;
	zoomOutEasing?: ApiZoomTransitionEasing;
	connectedZoomEasing?: ApiZoomTransitionEasing;
	zoomClassicMode?: boolean;
};

export type ApiCaptionCueWord = {
	text: string;
	startMs: number;
	endMs: number;
	leadingSpace?: boolean;
};

export type ApiCaptionCue = {
	id: string;
	startMs: number;
	endMs: number;
	text: string;
	words?: ApiCaptionCueWord[];
};

export type ApiCaptionCuePatch = Partial<Omit<ApiCaptionCue, "id">>;

export type ApiCaptionSettings = {
	enabled?: boolean;
	language?: string;
	fontFamily?: string;
	fontSize?: number;
	bottomOffset?: number;
	maxWidth?: number;
	maxRows?: number;
	animationStyle?: ApiCaptionAnimation;
	boxRadius?: number;
	textColor?: string;
	inactiveTextColor?: string;
	backgroundOpacity?: number;
};

type RecordValue = Record<string, unknown>;

function normalize<T>(callback: () => T): ApiNormalizeResult<T> {
	try {
		return { success: true, config: callback() };
	} catch (error) {
		return {
			success: false,
			status: 400,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

function isRecord(value: unknown): value is RecordValue {
	return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function assertRecord(value: unknown, field: string): RecordValue {
	if (!isRecord(value)) {
		throw new Error(`${field} must be an object`);
	}
	return value;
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

function normalizeOptionalString(
	target: Record<string, unknown>,
	source: RecordValue,
	field: string,
) {
	if (source[field] !== undefined) {
		target[field] = normalizeNonEmptyString(source[field], field);
	}
}

function normalizeBoolean(value: unknown, field: string): boolean {
	if (typeof value !== "boolean") {
		throw new Error(`${field} must be a boolean`);
	}
	return value;
}

function normalizeOptionalBoolean(
	target: Record<string, unknown>,
	source: RecordValue,
	field: string,
) {
	if (source[field] !== undefined) {
		target[field] = normalizeBoolean(source[field], field);
	}
}

function normalizeNumberInRange(value: unknown, field: string, min: number, max: number) {
	if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
		throw new Error(`${field} must be a number from ${min} to ${max}`);
	}
	return value;
}

function normalizeIntegerInRange(value: unknown, field: string, min: number, max: number) {
	const normalized = normalizeNumberInRange(value, field, min, max);
	if (!Number.isInteger(normalized)) {
		throw new Error(`${field} must be an integer from ${min} to ${max}`);
	}
	return normalized;
}

function normalizeOptionalNumberInRange(
	target: Record<string, unknown>,
	source: RecordValue,
	field: string,
	min: number,
	max: number,
) {
	if (source[field] !== undefined) {
		target[field] = normalizeNumberInRange(source[field], field, min, max);
	}
}

function normalizeOptionalIntegerInRange(
	target: Record<string, unknown>,
	source: RecordValue,
	field: string,
	min: number,
	max: number,
) {
	if (source[field] !== undefined) {
		target[field] = normalizeIntegerInRange(source[field], field, min, max);
	}
}

function normalizeStartEndMs(
	source: RecordValue,
	target: Record<string, unknown>,
	required: boolean,
) {
	if (source.startMs !== undefined) {
		target.startMs = normalizeNumberInRange(
			source.startMs,
			"startMs",
			0,
			Number.MAX_SAFE_INTEGER,
		);
	} else if (required) {
		throw new Error("startMs is required");
	}

	if (source.endMs !== undefined) {
		target.endMs = normalizeNumberInRange(source.endMs, "endMs", 0, Number.MAX_SAFE_INTEGER);
	} else if (required) {
		throw new Error("endMs is required");
	}

	const startMs = target.startMs;
	const endMs = target.endMs;
	if (typeof startMs === "number" && typeof endMs === "number" && endMs <= startMs) {
		throw new Error("endMs must be greater than startMs");
	}
}

function normalizeZoomDepth(value: unknown): ApiZoomDepth {
	if (value !== 1 && value !== 2 && value !== 3 && value !== 4 && value !== 5 && value !== 6) {
		throw new Error("depth must be an integer from 1 to 6");
	}
	return value;
}

function normalizeZoomMode(value: unknown): ApiZoomMode {
	if (value !== "auto" && value !== "manual") {
		throw new Error("mode must be auto or manual");
	}
	return value;
}

function normalizeZoomFocus(value: unknown): ApiZoomRegion["focus"] {
	const focus = assertRecord(value, "focus");
	return {
		cx: normalizeNumberInRange(focus.cx, "focus.cx", 0, 1),
		cy: normalizeNumberInRange(focus.cy, "focus.cy", 0, 1),
	};
}

function normalizeZoomRegion(value: unknown): ApiZoomRegion {
	const source = assertRecord(value, "zoom");
	const target: Record<string, unknown> = {
		id: normalizeNonEmptyString(source.id, "id"),
	};
	normalizeStartEndMs(source, target, true);
	target.depth = normalizeZoomDepth(source.depth);
	target.focus = normalizeZoomFocus(source.focus);
	if (source.mode !== undefined) {
		target.mode = normalizeZoomMode(source.mode);
	}
	return target as ApiZoomRegion;
}

function normalizeZoomPatch(value: unknown): ApiZoomRegionPatch {
	const source = assertRecord(value, "zoom patch");
	const target: Record<string, unknown> = {};
	normalizeStartEndMs(source, target, false);
	if (source.depth !== undefined) {
		target.depth = normalizeZoomDepth(source.depth);
	}
	if (source.focus !== undefined) {
		target.focus = normalizeZoomFocus(source.focus);
	}
	if (source.mode !== undefined) {
		target.mode = normalizeZoomMode(source.mode);
	}
	if (Object.keys(target).length === 0) {
		throw new Error("zoom patch must include at least one supported field");
	}
	return target as ApiZoomRegionPatch;
}

function assertUniqueIds(items: Array<{ id: string }>, field: string) {
	const seen = new Set<string>();
	for (const item of items) {
		if (seen.has(item.id)) {
			throw new Error(`${field} contains duplicate id ${item.id}`);
		}
		seen.add(item.id);
	}
}

function normalizeEasing(value: unknown, field: string): ApiZoomTransitionEasing {
	if (
		value !== "recordly" &&
		value !== "glide" &&
		value !== "smooth" &&
		value !== "snappy" &&
		value !== "linear"
	) {
		throw new Error(`${field} must be recordly, glide, smooth, snappy, or linear`);
	}
	return value;
}

function normalizeOptionalEasing(
	target: Record<string, unknown>,
	source: RecordValue,
	field: string,
) {
	if (source[field] !== undefined) {
		target[field] = normalizeEasing(source[field], field);
	}
}

function normalizeCaptionAnimation(value: unknown): ApiCaptionAnimation {
	if (value !== "none" && value !== "fade" && value !== "rise" && value !== "pop") {
		throw new Error("animationStyle must be none, fade, rise, or pop");
	}
	return value;
}

function normalizeCaptionWord(value: unknown): ApiCaptionCueWord {
	const source = assertRecord(value, "word");
	const target: Record<string, unknown> = {
		text: normalizeNonEmptyString(source.text, "word.text"),
	};
	normalizeStartEndMs(source, target, true);
	if (source.leadingSpace !== undefined) {
		target.leadingSpace = normalizeBoolean(source.leadingSpace, "word.leadingSpace");
	}
	return target as ApiCaptionCueWord;
}

function normalizeCaptionCue(value: unknown): ApiCaptionCue {
	const source = assertRecord(value, "caption");
	const target: Record<string, unknown> = {
		id: normalizeNonEmptyString(source.id, "id"),
		text: normalizeNonEmptyString(source.text, "text"),
	};
	normalizeStartEndMs(source, target, true);
	if (source.words !== undefined) {
		if (!Array.isArray(source.words)) {
			throw new Error("words must be an array");
		}
		target.words = source.words.map((word) => normalizeCaptionWord(word));
	}
	return target as ApiCaptionCue;
}

function normalizeCaptionCuePatch(value: unknown): ApiCaptionCuePatch {
	const source = assertRecord(value, "caption patch");
	const target: Record<string, unknown> = {};
	normalizeStartEndMs(source, target, false);
	if (source.text !== undefined) {
		target.text = normalizeNonEmptyString(source.text, "text");
	}
	if (source.words !== undefined) {
		if (!Array.isArray(source.words)) {
			throw new Error("words must be an array");
		}
		target.words = source.words.map((word) => normalizeCaptionWord(word));
	}
	if (Object.keys(target).length === 0) {
		throw new Error("caption patch must include at least one supported field");
	}
	return target as ApiCaptionCuePatch;
}

export function normalizeApiZoomRegionListPayload(
	value: unknown,
): ApiNormalizeResult<{ zooms: ApiZoomRegion[] }> {
	return normalize(() => {
		const source = assertRecord(value, "request body");
		if (!Array.isArray(source.zooms)) {
			throw new Error("zooms must be an array");
		}
		const zooms = source.zooms.map((zoom) => normalizeZoomRegion(zoom));
		assertUniqueIds(zooms, "zooms");
		return { zooms };
	});
}

export function normalizeApiZoomRegionPayload(value: unknown): ApiNormalizeResult<ApiZoomRegion> {
	return normalize(() => normalizeZoomRegion(value));
}

export function normalizeApiZoomRegionPatchPayload(
	value: unknown,
): ApiNormalizeResult<ApiZoomRegionPatch> {
	return normalize(() => normalizeZoomPatch(value));
}

export function normalizeApiZoomSettingsPayload(
	value: unknown,
): ApiNormalizeResult<ApiZoomSettings> {
	return normalize(() => {
		const source = assertRecord(value, "request body");
		const target: Record<string, unknown> = {};
		normalizeOptionalBoolean(target, source, "connectZooms");
		normalizeOptionalNumberInRange(target, source, "zoomSmoothness", 0, 1);
		normalizeOptionalNumberInRange(target, source, "zoomMotionBlur", 0, 2);
		normalizeOptionalNumberInRange(target, source, "zoomTemporalMotionBlur", 0, 2);
		normalizeOptionalNumberInRange(target, source, "zoomInDurationMs", 60, 4000);
		normalizeOptionalNumberInRange(target, source, "zoomInOverlapMs", 0, 4000);
		normalizeOptionalNumberInRange(target, source, "zoomOutDurationMs", 60, 4000);
		normalizeOptionalNumberInRange(target, source, "connectedZoomGapMs", 0, 5000);
		normalizeOptionalNumberInRange(target, source, "connectedZoomDurationMs", 60, 4000);
		normalizeOptionalEasing(target, source, "zoomInEasing");
		normalizeOptionalEasing(target, source, "zoomOutEasing");
		normalizeOptionalEasing(target, source, "connectedZoomEasing");
		normalizeOptionalBoolean(target, source, "zoomClassicMode");
		return target as ApiZoomSettings;
	});
}

export function normalizeApiCaptionCueListPayload(
	value: unknown,
): ApiNormalizeResult<{ captions: ApiCaptionCue[] }> {
	return normalize(() => {
		const source = assertRecord(value, "request body");
		if (!Array.isArray(source.captions)) {
			throw new Error("captions must be an array");
		}
		const captions = source.captions.map((caption) => normalizeCaptionCue(caption));
		assertUniqueIds(captions, "captions");
		return { captions };
	});
}

export function normalizeApiCaptionCuePayload(value: unknown): ApiNormalizeResult<ApiCaptionCue> {
	return normalize(() => normalizeCaptionCue(value));
}

export function normalizeApiCaptionCuePatchPayload(
	value: unknown,
): ApiNormalizeResult<ApiCaptionCuePatch> {
	return normalize(() => normalizeCaptionCuePatch(value));
}

export function normalizeApiCaptionSettingsPayload(
	value: unknown,
): ApiNormalizeResult<ApiCaptionSettings> {
	return normalize(() => {
		const source = assertRecord(value, "request body");
		const target: Record<string, unknown> = {};
		normalizeOptionalBoolean(target, source, "enabled");
		normalizeOptionalString(target, source, "language");
		normalizeOptionalString(target, source, "fontFamily");
		normalizeOptionalNumberInRange(target, source, "fontSize", 16, 72);
		normalizeOptionalNumberInRange(target, source, "bottomOffset", 0, 30);
		normalizeOptionalNumberInRange(target, source, "maxWidth", 40, 95);
		normalizeOptionalIntegerInRange(target, source, "maxRows", 1, 4);
		if (source.animationStyle !== undefined) {
			target.animationStyle = normalizeCaptionAnimation(source.animationStyle);
		}
		normalizeOptionalNumberInRange(target, source, "boxRadius", 0, 40);
		normalizeOptionalString(target, source, "textColor");
		normalizeOptionalString(target, source, "inactiveTextColor");
		normalizeOptionalNumberInRange(target, source, "backgroundOpacity", 0, 1);
		return target as ApiCaptionSettings;
	});
}
