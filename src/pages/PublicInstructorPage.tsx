"use client";

import React, { useState, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { 
  format, 
  parseISO, 
  startOfMonth, 
  addHours, 
  addWeeks, 
  startOfDay, 
  setHours, 
  setMinutes, 
  differenceInMinutes,
  isSameDay
} from "date-fns";
import {
  Car,
  CalendarDays,
  PoundSterling,
  Clock,
  AlertTriangle,
  Info,
  Ban,
  GraduationCap,
  ChevronRight,
  EyeOff,
  Timer,
  MessageSquareQuote,
  Star,
  Check,
  ShieldCheck
} from "lucide-react";
import { cn } from "@/lib/utils";

const PublicInstructorPage = () => {
  const { identifier } = useParams<{ identifier: string }>();
  const [filterDuration, setFilterDuration] = useState<number>(60);
  const [isCustomDuration, setIsCustomDuration] = useState(false);
  const [customMinutes, setCustomMinutes] = useState("45");
  const [activeTab, setActiveTab] = useState<"about" | "availability" | "restrictions">("about");

  const effectiveDuration = useMemo(() => {
    const parsed = parseInt(customMinutes, 10);
    return isCustomDuration ? (isNaN(parsed) ? 60 : parsed) : filterDuration;
  }, [isCustomDuration, customMinutes, filterDuration]);

  const { data: instructor, isLoading: isLoadingProfile } = useQuery({
    queryKey: ['public-instructor', identifier],
    queryFn: async () => {
      if (!identifier) return null;

      const publicProfileFields = "id, first_name, last_name, logo_url, hourly_rate, rate_1h, rate_1_5h, rate_2h, public_slug, is_public, show_availability_publicly, booking_mode, min_booking_notice_hours, max_booking_advance_weeks, booking_interval_mins, booking_buffer_mins, working_hours, show_prices_on_booking, public_testimonials, public_bio, auto_hide_test_dates";

      const { data: bySlug } = await supabase
        .from("profiles")
        .select(publicProfileFields)
        .eq("public_slug", identifier)
        .eq("is_public", true)
        .maybeSingle();
      
      if (bySlug) return bySlug;

      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (uuidRegex.test(identifier)) {
        const { data: byId } = await supabase
          .from("profiles")
          .select(publicProfileFields)
          .eq("id", identifier)
          .eq("is_public", true)
          .maybeSingle();
        
        return byId;
      }

      return null;
    },
    enabled: !!identifier
  });

  const { data: allBookings = [] } = useQuery({
    queryKey: ['public-all-bookings', instructor?.id],
    queryFn: async () => {
      const start = startOfDay(new Date()).toISOString();
      const end = addWeeks(new Date(), 4).toISOString();
      const { data } = await supabase
        .from("bookings")
        .select("id, start_time, end_time, status")
        .eq("user_id", instructor!.id)
        .gte("end_time", start)
        .lte("start_time", end)
        .neq("status", "cancelled");
      return data || [];
    },
    enabled: !!instructor?.id && !!instructor?.show_availability_publicly
  });

  const { data: unavailability = { manual: [], tests: [] } } = useQuery({
    queryKey: ['public-unavailability', instructor?.id, instructor?.auto_hide_test_dates],
    queryFn: async () => {
      const today = format(new Date(), "yyyy-MM-dd");
      const now = new Date().toISOString();

      const queries = [
        supabase
          .from("instructor_unavailability")
          .select("*")
          .eq("user_id", instructor!.id)
          .gte("end_date", today)
      ];

      if (instructor?.auto_hide_test_dates !== false) {
        queries.push(
          supabase.from("bookings")
            .select("start_time")
            .eq("user_id", instructor!.id)
            .eq("lesson_type", "Driving Test")
            .neq("status", "cancelled")
            .gte("start_time", now)
        );
      }

      const results = await Promise.all(queries);
      return {
        manual: results[0].data || [],
        tests: results[1]?.data || []
      };
    },
    enabled: !!instructor?.id
  });

  const calculatedAvailability = useMemo(() => {
    if (!instructor || !instructor.show_availability_publicly) return [];

    const mode = instructor.booking_mode || "gaps";
    const now = new Date();
    const noticeHours = instructor.min_booking_notice_hours ?? 48;
    const advanceWeeks = instructor.max_booking_advance_weeks ?? 12;
    const minStartTimeMs = addHours(now, noticeHours).getTime();
    const maxStartTimeMs = addWeeks(now, advanceWeeks).getTime();
    const durationMs = effectiveDuration * 60000;
    const intervalMs = Math.max(15, instructor.booking_interval_mins || 30) * 60000;
    const bufferMs = (instructor.booking_buffer_mins || 0) * 60000;

    const busyPeriods = allBookings
      .filter(b => b.status !== 'available')
      .map(b => ({
        start: parseISO(b.start_time).getTime() - bufferMs,
        end: parseISO(b.end_time).getTime() + bufferMs
      }));

    const slots: any[] = [];
    const daysToSearch = 14;

    for (let i = 0; i < daysToSearch; i++) {
      const day = addHours(startOfDay(now), i * 24);
      const dateKey = format(day, 'yyyy-MM-dd');
      
      const isRestricted = unavailability.manual.some(m => 
        isSameDay(parseISO(m.start_date), day) || 
        (day >= parseISO(m.start_date) && day <= parseISO(m.end_date))
      );

      if (isRestricted) continue;

      if (mode === "gaps") {
        const manualGaps = allBookings.filter(b => b.status === 'available' && b.start_time.startsWith(dateKey));
        manualGaps.forEach(gap => {
          const gapStartMs = parseISO(gap.start_time).getTime();
          const gapEndMs = parseISO(gap.end_time).getTime();
          let currentPointerMs = gapStartMs;
          
          while (currentPointerMs + durationMs <= gapEndMs && slots.length < 20) {
            const endPointerMs = currentPointerMs + durationMs;
            const isClashing = busyPeriods.some(busy => currentPointerMs < busy.end && endPointerMs > busy.start);
            
            if (currentPointerMs >= minStartTimeMs && currentPointerMs <= maxStartTimeMs && !isClashing) {
              slots.push({ 
                start_time: new Date(currentPointerMs).toISOString(), 
                end_time: new Date(endPointerMs).toISOString() 
              });
            }
            currentPointerMs += intervalMs;
          }
        });
      } else {
        const dayOfWeek = day.getDay().toString();
        const dayConfig = instructor.working_hours?.[dayOfWeek];
        
        if (dayConfig?.active) {
          const parseTime = (t: any) => {
            if (typeof t === 'number') return [t, 0];
            const parts = (t || "09:00").split(':').map(Number);
            return parts.length === 2 ? parts : [9, 0];
          };
          
          const [startH, startM] = parseTime(dayConfig.start);
          const [endH, endM] = parseTime(dayConfig.end);
          const dayStartMs = setMinutes(setHours(startOfDay(day), startH), startM).getTime();
          const dayEndMs = setMinutes(setHours(startOfDay(day), endH), endM).getTime();

          let currentPointerMs = dayStartMs;
          while (currentPointerMs + durationMs <= dayEndMs && slots.length < 20) {
            const endPointerMs = currentPointerMs + durationMs;
            const isClashing = busyPeriods.some(busy => currentPointerMs < busy.end && endPointerMs > busy.start);
            
            if (currentPointerMs >= minStartTimeMs && currentPointerMs <= maxStartTimeMs && !isClashing) {
              slots.push({ 
                start_time: new Date(currentPointerMs).toISOString(), 
                end_time: new Date(endPointerMs).toISOString() 
              });
            }
            currentPointerMs += intervalMs;
          }
        }
      }
      if (slots.length >= 20) break;
    }
    return slots;
  }, [instructor, allBookings, unavailability.manual, effectiveDuration]);

  const calculatePrice = (durationMins: number) => {
    if (!instructor) return 0;
    const hours = durationMins / 60;
    if (hours === 1 && instructor.rate_1h) return instructor.rate_1h;
    if (hours === 1.5 && instructor.rate_1_5h) return instructor.rate_1_5h;
    if (hours === 2 && instructor.rate_2h) return instructor.rate_2h;
    return hours * (instructor.hourly_rate || 0);
  };

  const groupedAvailability = useMemo(() => {
    const groups: Record<string, { slots: any[], sortDate: number }> = {};
    calculatedAvailability.forEach(slot => {
      const date = parseISO(slot.start_time);
      const monthKey = format(date, 'MMMM yyyy');
      if (!groups[monthKey]) {
        groups[monthKey] = { slots: [], sortDate: startOfMonth(date).getTime() };
      }
      groups[monthKey].slots.push(slot);
    });
    return Object.entries(groups).sort((a, b) => a[1].sortDate - b[1].sortDate);
  }, [calculatedAvailability]);

  const groupedRestrictions = useMemo(() => {
    const allItems: any[] = [
      ...unavailability.manual.map(m => ({ ...m, type: 'manual', date: parseISO(m.start_date) })),
      ...unavailability.tests.map(t => ({ ...t, type: 'test', date: parseISO(t.start_time) }))
    ];
    allItems.sort((a, b) => a.date.getTime() - b.date.getTime());
    const groups: Record<string, { items: any[], sortDate: number }> = {};
    allItems.forEach(item => {
      const monthKey = format(item.date, 'MMMM yyyy');
      if (!groups[monthKey]) {
        groups[monthKey] = { items: [], sortDate: startOfMonth(item.date).getTime() };
      }
      groups[monthKey].items.push(item);
    });
    return Object.entries(groups).sort((a, b) => a[1].sortDate - b[1].sortDate);
  }, [unavailability]);

  if (isLoadingProfile) {
    return (
      <div className="max-w-4xl mx-auto p-6 space-y-8">
        <Skeleton className="h-40 w-full rounded-3xl" />
        <div className="grid gap-6 md:grid-cols-3">
          <Skeleton className="h-64 w-full rounded-2xl" />
          <Skeleton className="h-64 md:col-span-2 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!instructor) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <Ban className="h-16 w-16 text-muted-foreground mb-4" />
        <h1 className="text-2xl font-bold">Profile Not Found</h1>
        <p className="text-muted-foreground mt-2">This instructor profile is either private or does not exist.</p>
        <Button asChild variant="outline" className="mt-6">
          <Link to="/">Return to App</Link>
        </Button>
      </div>
    );
  }

  const showPrices = instructor?.show_prices_on_booking ?? true;

  const testimonials: Array<{ name: string; text: string; rating?: number }> =
    Array.isArray(instructor?.public_testimonials) ? instructor.public_testimonials : [];

  const averageRating = testimonials.length > 0
    ? testimonials.reduce((sum, t) => sum + (t.rating || 5), 0) / testimonials.length
    : 0;

  return (
    <div className="min-h-screen bg-slate-50/50 pb-20">
      <div className="max-w-5xl mx-auto p-4 sm:p-8 space-y-8">
        <div className="bg-white rounded-3xl border shadow-sm overflow-hidden">
          <div className="h-32 bg-gradient-to-r from-primary/10 via-primary/5 to-primary/10 border-b" />
          <div className="px-6 pb-8 -mt-12 flex flex-col sm:flex-row items-center sm:items-end gap-6">
            <div className="h-24 w-24 rounded-2xl bg-white border-4 border-white shadow-md flex items-center justify-center overflow-hidden shrink-0">
              {instructor.logo_url ? (
                <img src={instructor.logo_url} alt="Logo" className="h-full w-full object-contain" />
              ) : (
                <Car className="h-12 w-12 text-primary/20" />
              )}
            </div>
            <div className="flex-1 text-center sm:text-left space-y-1">
              <h1 className="text-3xl font-black tracking-tight">{instructor.first_name} {instructor.last_name}</h1>
              <p className="text-muted-foreground font-medium flex items-center justify-center sm:justify-start gap-2">
                <GraduationCap className="h-4 w-4 text-primary/60" /> Professional Driving Instructor
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center gap-2 px-1">
            <Timer className="h-4 w-4 text-muted-foreground" />
            <span className="text-xs font-bold uppercase text-muted-foreground tracking-wider">Select Lesson Length</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl">
            {[60, 90, 120].map((mins) => (
              <button
                key={mins}
                onClick={() => { setFilterDuration(mins); setIsCustomDuration(false); }}
                className={cn(
                  "flex flex-col items-center justify-center p-4 rounded-2xl border-2 transition-all",
                  (!isCustomDuration && filterDuration === mins)
                    ? "border-primary bg-primary/5 shadow-sm"
                    : "border-muted bg-card hover:border-muted-foreground/30"
                )}
              >
                <span className="text-[10px] font-bold uppercase tracking-tight opacity-70">
                  {mins === 60 ? "1 Hour" : mins === 90 ? "1.5 Hours" : "2 Hours"}
                </span>
                {showPrices && (
                  <span className="text-xl font-black text-primary">
                    £{calculatePrice(mins).toFixed(2)}
                  </span>
                )}
              </button>
            ))}
            <button
              onClick={() => setIsCustomDuration(true)}
              className={cn(
                "flex flex-col items-center justify-center p-4 rounded-2xl border-2 transition-all",
                isCustomDuration
                  ? "border-primary bg-primary/5 shadow-sm"
                  : "border-muted bg-card hover:border-muted-foreground/30"
              )}
            >
              <span className="text-[10px] font-bold uppercase tracking-tight opacity-70">Custom</span>
              <span className="text-xl font-black text-primary">
                {isCustomDuration ? `${customMinutes}m` : "..."}
              </span>
            </button>
          </div>

          {isCustomDuration && (
            <div className="mt-4 flex items-center gap-3 p-4 bg-white border rounded-2xl max-w-xs animate-in slide-in-from-top-2 duration-200">
              <div className="space-y-1 flex-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Minutes</Label>
                <Input
                  type="number"
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  className="h-10 font-bold"
                  min="15"
                  max="300"
                />
              </div>
              {showPrices && (
                <div className="text-right pt-5">
                  <p className="text-xs font-bold text-muted-foreground">Price</p>
                  <p className="text-lg font-black text-primary">£{calculatePrice(parseInt(customMinutes) || 0).toFixed(2)}</p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-8 lg:grid-cols-3">
          <div className="lg:col-span-1 space-y-6">
            <Card className="border-none shadow-sm overflow-hidden">
              <CardHeader className="bg-green-600 text-white pb-4">
                <CardTitle className="text-lg flex items-center gap-2">
                  <PoundSterling className="h-5 w-5" /> Lesson Rates
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                {[
                  { label: "1 Hour", value: instructor.rate_1h || instructor.hourly_rate },
                  { label: "1.5 Hours", value: instructor.rate_1_5h || ((instructor.hourly_rate || 0) * 1.5) },
                  { label: "2 Hours", value: instructor.rate_2h || ((instructor.hourly_rate || 0) * 2) }
                ].map((rate, i) => (
                  <div key={i} className="flex justify-between items-center p-3 bg-muted/30 rounded-xl border border-muted">
                    <span className="text-sm font-bold text-muted-foreground uppercase tracking-tight">{rate.label}</span>
                    <span className="font-black text-lg text-primary">£{Number(rate.value).toFixed(2)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            {instructor.public_bio && false && (
              <Card className="border-none shadow-sm overflow-hidden">
                <CardHeader className="bg-blue-600 text-white pb-4">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Info className="h-5 w-5" /> About Me
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4">
                  <div className="p-4 bg-muted/30 rounded-xl border border-muted">
                    <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap italic">
                      "{instructor.public_bio}"
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card className="border-none shadow-sm overflow-hidden">
              <CardHeader className="bg-emerald-600 text-white pb-4">
                <CardTitle className="text-lg flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5" /> Why Choose Me
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                {[
                  { label: "Qualified Instructor", desc: "Fully certified and experienced" },
                  { label: "Flexible Scheduling", desc: "Book at times that suit you" },
                  { label: "Patient Teaching", desc: "Learn at your own pace" },
                  { label: "Modern Vehicle", desc: "Comfortable and safe car" }
                ].map((item, i) => (
                  <div key={i} className="flex items-start gap-3 p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                    <div className="h-8 w-8 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
                      <Check className="h-4 w-4 text-emerald-600" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-emerald-800">{item.label}</p>
                      <p className="text-xs text-emerald-600">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {testimonials.length > 0 && (
              <Card className="border-none shadow-sm overflow-hidden bg-gradient-to-br from-amber-50 to-orange-50">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2 text-amber-700">
                      <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                      Latest Review
                    </CardTitle>
                    <div className="flex items-center gap-1">
                      {[1,2,3,4,5].map(s => (
                        <Star
                          key={s}
                          className={cn(
                            "h-3.5 w-3.5",
                            s <= (testimonials[testimonials.length - 1]?.rating || 5)
                              ? "fill-amber-400 text-amber-400"
                              : "fill-slate-200 text-slate-300"
                          )}
                        />
                      ))}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-sm text-foreground leading-relaxed italic">
                    "{testimonials[testimonials.length - 1]?.text}"
                  </p>
                  <p className="mt-3 text-xs font-black text-amber-700 uppercase tracking-wide">
                    — {testimonials[testimonials.length - 1]?.name}
                  </p>
                </CardContent>
              </Card>
            )}

            {testimonials.length > 0 && (
              <Card className="border-none shadow-sm overflow-hidden">
                <CardHeader className="bg-amber-500 text-white pb-4">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Star className="h-5 w-5" /> Student Reviews
                    {averageRating > 0 && (
                      <span className="ml-2 text-sm font-normal opacity-80">
                        ({averageRating.toFixed(1)}/5.0)
                      </span>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4">
                  <div className="h-64 overflow-y-auto space-y-3 pr-2 scrollbar-thin scrollbar-thumb-amber-300 scrollbar-track-amber-50">
                    {testimonials.map((t, i) => (
                      <div key={i} className="relative p-4 bg-amber-50 rounded-xl border border-amber-100">
                        <div className="flex items-center gap-1 mb-2">
                          {[1,2,3,4,5].map(s => (
                            <Star
                              key={s}
                              className={cn(
                                "h-3.5 w-3.5",
                                s <= (t.rating || 5)
                                  ? "fill-amber-400 text-amber-400"
                                  : "fill-slate-200 text-slate-300"
                              )}
                            />
                          ))}
                        </div>
                        <p className="text-sm text-muted-foreground leading-relaxed italic">"{t.text}"</p>
                        <p className="mt-2 text-xs font-black text-amber-700 uppercase tracking-wide">
                          — {t.name}
                        </p>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground mt-3 text-center">
                    {testimonials.length} review{testimonials.length !== 1 ? 's' : ''}
                  </p>
                </CardContent>
              </Card>
            )}
          </div>

          <div className="lg:col-span-2 space-y-8">
            <Card className="border-none shadow-sm overflow-hidden">
              <div className="bg-white border-b">
                <div className="flex items-center" role="tablist">
                  <button
                    onClick={() => setActiveTab("about")}
                    className={cn(
                      "flex-1 px-4 py-3 text-sm font-bold transition-all border-b-2 flex items-center justify-center gap-2",
                      activeTab === "about"
                        ? "border-primary text-primary bg-primary/5"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
                    )}
                  >
                    <Info className="h-4 w-4" />
                    About Me
                  </button>
                  <button
                    onClick={() => setActiveTab("availability")}
                    className={cn(
                      "flex-1 px-4 py-3 text-sm font-bold transition-all border-b-2 flex items-center justify-center gap-2",
                      activeTab === "availability"
                        ? "border-primary text-primary bg-primary/5"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
                    )}
                  >
                    <CalendarDays className="h-4 w-4" />
                    Check Availability
                  </button>
                  <button
                    onClick={() => setActiveTab("restrictions")}
                    className={cn(
                      "flex-1 px-4 py-3 text-sm font-bold transition-all border-b-2 flex items-center justify-center gap-2",
                      activeTab === "restrictions"
                        ? "border-primary text-primary bg-primary/5"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
                    )}
                  >
                    <AlertTriangle className="h-4 w-4" />
                    Restrictions
                  </button>
                </div>
              </div>
            </Card>

            {activeTab === "about" && (
              <Card className="border-none shadow-sm overflow-hidden">
                <CardHeader className="bg-blue-600 text-white pb-4">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Info className="h-5 w-5" /> About Me
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-6">
                  {instructor.public_bio ? (
                    <div className="p-4 bg-blue-50 rounded-xl border border-blue-100">
                      <p className="text-base text-foreground leading-relaxed whitespace-pre-wrap italic">
                        "{instructor.public_bio}"
                      </p>
                    </div>
                  ) : (
                    <div className="p-8 text-center text-muted-foreground italic bg-muted/20 rounded-xl border border-dashed">
                      <Info className="h-10 w-10 text-muted-foreground/40 mx-auto mb-2" />
                      No bio available yet.
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {activeTab === "availability" && (
              <Card className="border-none shadow-sm overflow-hidden">
                <CardHeader className="bg-primary text-white pb-4">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <CalendarDays className="h-5 w-5" /> Current Availability
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4">
                  {!instructor.show_availability_publicly ? (
                    <div className="p-12 text-center space-y-3 bg-muted/20 rounded-xl border border-dashed">
                      <EyeOff className="h-10 w-10 text-muted-foreground/40 mx-auto" />
                      <p className="text-sm text-muted-foreground font-medium">Availability is currently private.</p>
                      <p className="text-xs text-muted-foreground">Please contact the instructor directly to inquire about lessons.</p>
                    </div>
                  ) : groupedAvailability.length === 0 ? (
                    <div className="p-12 text-center text-muted-foreground italic bg-muted/20 rounded-xl border border-dashed">
                      No public slots available right now for a {effectiveDuration}m lesson.
                    </div>
                  ) : (
                    <div className="space-y-8">
                      {groupedAvailability.map(([month, data]) => (
                        <div key={month} className="space-y-4">
                          <div className="flex items-center gap-3">
                            <div className="bg-primary text-white font-black px-4 py-1.5 rounded-lg uppercase text-xs tracking-widest shadow-sm">
                              {month}
                            </div>
                            <div className="h-px flex-1 bg-muted" />
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {data.slots.map((slot, i) => (
                              <div key={i} className="flex flex-col items-start justify-between p-4 bg-muted/30 rounded-xl border border-muted hover:bg-muted/50 hover:border-primary/30 transition-all group">
                                <div className="min-w-0 mb-3">
                                  <p className="font-bold text-sm text-primary">{format(parseISO(slot.start_time), "EEEE, do")}</p>
                                  <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1 font-medium">
                                    <Clock className="h-3 w-3" /> {format(parseISO(slot.start_time), "p")} — {format(parseISO(slot.end_time), "p")}
                                  </p>
                                </div>
                                <div className="w-full flex items-center justify-end">
                                  <span className="text-xs font-bold text-primary/70 bg-primary/5 px-3 py-1.5 rounded-full">
                                    {effectiveDuration}m
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {activeTab === "restrictions" && (
              <Card className="border-none shadow-sm overflow-hidden">
                <CardHeader className="bg-orange-600 text-white pb-4">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5" /> Driving Test Restrictions
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4">
                  <CardDescription className="text-xs text-muted-foreground mb-6 font-medium italic">
                    Please avoid booking driving tests on these dates as the instructor is unavailable.
                  </CardDescription>

                  {groupedRestrictions.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground italic text-sm bg-muted/20 rounded-xl border border-dashed">
                      No specific test restrictions currently listed.
                    </div>
                  ) : (
                    <div className="space-y-8">
                      {groupedRestrictions.map(([month, data]) => (
                        <div key={month} className="space-y-4">
                          <div className="flex items-center gap-3">
                            <div className="bg-orange-600 text-white font-black px-4 py-1.5 rounded-lg uppercase text-xs tracking-widest shadow-sm">
                              {month}
                            </div>
                            <div className="h-px flex-1 bg-muted" />
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {data.items.map((item: any, i: number) => (
                              <div key={i} className="flex items-start gap-3 p-4 bg-muted/30 rounded-xl border border-muted">
                                {item.type === 'manual' ? (
                                  <Ban className="h-5 w-5 text-orange-600 mt-0.5 shrink-0" />
                                ) : (
                                  <Car className="h-5 w-5 text-blue-600 mt-0.5 shrink-0" />
                                )}
                                <div>
                                  <p className="text-sm font-bold text-primary">
                                    {item.type === 'manual' ? (
                                      <>
                                        {format(item.date, "EEEE, do")}
                                        {item.start_date !== item.end_date && ` — ${format(parseISO(item.end_date), "do")}`}
                                      </>
                                    ) : (
                                      format(item.date, "EEEE, do")
                                    )}
                                  </p>
                                  {item.type === 'manual' && item.reason && (
                                    <p className="text-xs text-muted-foreground mt-1 italic">"{item.reason}"</p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            <Card className="border-none shadow-sm overflow-hidden bg-gradient-to-br from-primary to-primary/80 text-white">
                          <CardContent className="p-8 text-center">
                            <h2 className="text-2xl font-black mb-3">Ready to Book a Lesson?</h2>
                            <p className="text-primary-foreground/80 mb-6 max-w-md mx-auto">
                              Choose your preferred lesson duration from the options above, then contact {instructor.first_name} directly to secure your slot.
                            </p>
                            <div className="flex flex-col sm:flex-row gap-3 justify-center">
                              <Button size="lg" className="bg-white text-primary hover:bg-primary/10 font-bold">
                                Contact Instructor
                              </Button>
                              <Button variant="outline" size="lg" className="border-white/30 text-white hover:bg-white/10 font-bold">
                                View Full Schedule
                              </Button>
                              <Button
                                asChild
                                variant="outline"
                                size="lg"
                                className="border-white/30 text-white hover:bg-white/10 font-bold"
                              >
                                <Link to={`/instructor/${identifier}/review`}>Leave a Review</Link>
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PublicInstructorPage;