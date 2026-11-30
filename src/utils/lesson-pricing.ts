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
  if (!profile) return 0;

  if (option !== "default") {
    return durationHours * getHourlyRateForOption(profile, option);
  }

  if (durationHours === 1 && profile.rate_1h != null) return profile.rate_1h;
  if (durationHours === 1.5 && profile.rate_1_5h != null) return profile.rate_1_5h;
  if (durationHours === 2 && profile.rate_2h != null) return profile.rate_2h;

  return durationHours * (profile.hourly_rate ?? 0);
};
