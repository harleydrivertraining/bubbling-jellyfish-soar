import { format } from "date-fns";

export interface WaitingAvailabilitySlot {
  day: string;
  start: string;
  end: string;
}

export interface AvailableScheduleSlot {
  start: Date | string;
  end: Date | string;
  status?: string;
  lessonType?: string;
}

const timeToMinutes = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

export const hasMatchingAvailableSlot = (
  availability: WaitingAvailabilitySlot[],
  scheduleSlots: AvailableScheduleSlot[],
  startMonth?: string | null,
  requestedLessonLengthMinutes = 60,
) => {
  return scheduleSlots.some((slot) => {
    const isAvailable = slot.status?.trim().toLowerCase() === "available" || slot.lessonType?.trim().toLowerCase() === "availability";
    if (!isAvailable) return false;

    const slotStart = slot.start instanceof Date ? slot.start : new Date(slot.start);
    const slotEnd = slot.end instanceof Date ? slot.end : new Date(slot.end);
    if (Number.isNaN(slotStart.getTime()) || Number.isNaN(slotEnd.getTime())) return false;

    if (startMonth && format(slotStart, "yyyy-MM") !== startMonth.slice(0, 7)) return false;

    const slotDay = format(slotStart, "EEEE").toLowerCase();
    const slotStartMinutes = slotStart.getHours() * 60 + slotStart.getMinutes();
    const slotEndMinutes = slotEnd.getHours() * 60 + slotEnd.getMinutes();

    return availability.some((preferredSlot) => {
      if (preferredSlot.day.trim().toLowerCase() !== slotDay) return false;

      const preferredStart = timeToMinutes(preferredSlot.start);
      const preferredEnd = timeToMinutes(preferredSlot.end);
      const overlapStart = Math.max(slotStartMinutes, preferredStart);
      const overlapEnd = Math.min(slotEndMinutes, preferredEnd);
      return overlapEnd - overlapStart >= requestedLessonLengthMinutes;
    });
  });
};

export const availabilitySummary = (availability: WaitingAvailabilitySlot[]) =>
  availability.length > 0
    ? availability.map((slot) => `${slot.day.slice(0, 3)} ${slot.start}–${slot.end}`).join(" · ")
    : "No availability recorded";

export const formatLessonLength = (minutes: number) => {
  if (minutes === 60) return "1 hour";
  if (minutes === 90) return "1.5 hours";
  if (minutes === 120) return "2 hours";
  return `${minutes} minutes`;
};
