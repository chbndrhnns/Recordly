export type ApiHudWindowLike = {
	isDestroyed: () => boolean;
};

type EnsureApiHudWindowOptions<TWindow extends ApiHudWindowLike> = {
	getHudOverlayWindow: () => TWindow | null;
	createHudOverlayWindow: () => TWindow;
};

export function ensureApiHudWindow<TWindow extends ApiHudWindowLike>({
	getHudOverlayWindow,
	createHudOverlayWindow,
}: EnsureApiHudWindowOptions<TWindow>): TWindow {
	const existingHud = getHudOverlayWindow();
	if (existingHud && !existingHud.isDestroyed()) {
		return existingHud;
	}

	const createdHud = createHudOverlayWindow();
	if (!createdHud || createdHud.isDestroyed()) {
		throw new Error("HUD window is not available for API recording command");
	}
	return createdHud;
}
