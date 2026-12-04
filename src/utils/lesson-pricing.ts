export type StudentPricingOption = "default" | "custom_1" | "custom_2" | "custom_3";

export interface LessonPricingProfile {
  hourly_rate?: number | null;
  rate_1h?: number | null;
  rate_1_5h?: number | null;
  rate_2h?: number | null;
  custom_hourly_rate_1?: number | null;
  custom_hourly_rate_2?: number | null;
  custom_hourly_rate_3?: number | null;
}

export const normalizeStudentPricingOption = (option: unknown): StudentPricingOption => {
  const value = String(option ?? "default").trim().toLowerCase().replace(/\s+/g, "_");

  if (value === "custom_1" || value === "custom_rate_1" || value === "custom1") return "custom_1";
  if (value === "custom_2" || value === "custom_rate_2" || value === "custom2") return "custom_2";
  if (value === "custom_3" || value === "custom_rate_3" || value === "custom3") return "custom_3";

  return "default";
};

export const getHourlyRateForOption = (
  profile: LessonPricingProfile | null | undefined,
  option: StudentPricingOption = "default",
) => {
  if (!profile) return 0;

  const normalizedOption = normalizeStudentPricingOption(option);
  if (normalizedOption === "custom_1") return Number(profile.custom_hourly_rate_1 ?? profile.hourly_rate ?? 0);
  if (normalizedOption === "custom_2") return Number(profile.custom_hourly_rate_2 ?? profile.hourly_rate ?? 0);
  if (normalizedOption === "custom_3") return Number(profile.custom_hourly_rate_3 ?? profile.hourly_rate ?? 0);

  return Number(profile.hourly_rate ?? 0);
};

export const calculateLessonPrice = (
  durationHours: number,
  profile: LessonPricingProfile | null | undefined,
  option: StudentPricingOption = "default",
) => {
  if (!profile || !Number.isFinite(durationHours) || durationHours <= 0) return 0;

  const durationMinutes = Math.round(durationHours * 60);
  const normalizedOption = normalizeStudentPricingOption(option);

  if (normalizedOption !== "default") {
    return (durationMinutes / 60) * getHourlyRateForOption(profile, normalizedOption);
  }

  if (durationMinutes === 60 && Number(profile.rate_1h) > 0) return Number(profile.rate_1h);
  if (durationMinutes === 90 && Number(profile.rate_1_5h) > 0) return Number(profile.rate_1_5h);
  if (durationMinutes === 120 && Number(profile.rate_2h) > 0) return Number(profile.rate_2h);

  return (durationMinutes / 60) * Number(profile.hourly_rate ?? 0);
};
