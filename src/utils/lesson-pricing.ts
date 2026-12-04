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

export const getHourlyRateForOption = (
  profile: LessonPricingProfile | null | undefined,
  option: StudentPricingOption = "default",
) => {
  if (!profile) return 0;

  if (option === "custom_1") return profile.custom_hourly_rate_1 ?? profile.hourly_rate ?? 0;
  if (option === "custom_2") return profile.custom_hourly_rate_2 ?? profile.hourly_rate ?? 0;
  if (option === "custom_3") return profile.custom_hourly_rate_3 ?? profile.hourly_rate ?? 0;

  return profile.hourly_rate ?? 0;
};

export const calculateLessonPrice = (
  durationHours: number,
  profile: LessonPricingProfile | null | undefined,
  option: StudentPricingOption = "default",
) => {
  if (!profile || !Number.isFinite(durationHours) || durationHours <= 0) return 0;

  const durationMinutes = Math.round(durationHours * 60);

  if (option !== "default") {
    return (durationMinutes / 60) * getHourlyRateForOption(profile, option);
  }

  if (durationMinutes === 60 && Number(profile.rate_1h) > 0) return Number(profile.rate_1h);
  if (durationMinutes === 90 && Number(profile.rate_1_5h) > 0) return Number(profile.rate_1_5h);
  if (durationMinutes === 120 && Number(profile.rate_2h) > 0) return Number(profile.rate_2h);

  return (durationMinutes / 60) * Number(profile.hourly_rate ?? 0);
};
