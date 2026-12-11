export interface ResolvedHospitalFeatures {
  turnTracker: boolean;
  kitWorkflow: boolean;
  ivrReminders: boolean;
  lobby3d: boolean;
}

/**
 * Resolves hospital feature toggles with consistent V2 defaults (enabled unless explicitly false).
 */
export function resolveHospitalFeatures(settings?: {
  features?: {
    turnTracker?: boolean;
    kitWorkflow?: boolean;
    ivrReminders?: boolean;
    lobby3d?: boolean;
  } | null;
} | null): ResolvedHospitalFeatures {
  const f = settings?.features;
  return {
    turnTracker: f?.turnTracker !== false,
    kitWorkflow: f?.kitWorkflow !== false,
    ivrReminders: f?.ivrReminders !== false,
    lobby3d: f?.lobby3d !== false,
  };
}
