"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/auth/SessionContextProvider";
import { showSuccess, showError } from "@/utils/toast";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { User, Clock, Shield, CalendarRange, Timer, PoundSterling } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";

const DAYS = [
  { id: "1", label: "Monday" },
  { id: "2", label: "Tuesday" },
  { id: "3", label: "Wednesday" },
  { id: "4", label: "Thursday" },
  { id: "5", label: "Friday" },
  { id: "6", label: "Saturday" },
  { id: "0", label: "Sunday" },
];

const generateTimeOptions = () => {
  const options = [];
  for (let hour = 0; hour < 24; hour++) {
    for (let min = 0; min < 60; min += 15) {
      const time = `${hour.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
      options.push(time);
    }
  }
  return options;
};

const TIME_OPTIONS = generateTimeOptions();

const formSchema = z.object({
  first_name: z.string().optional().nullable(),
  last_name: z.string().optional().nullable(),
  hourly_rate: z.preprocess(
    (val) => (val === "" ? null : Number(val)),
    z.number().min(0).nullable().optional()
  ),
  rate_1h: z.preprocess((val) => (val === "" ? null : Number(val)), z.number().min(0).nullable().optional()),
  rate_1_5h: z.preprocess((val) => (val === "" ? null : Number(val)), z.number().min(0).nullable().optional()),
  rate_2h: z.preprocess((val) => (val === "" ? null : Number(val)), z.number().min(0).nullable().optional()),
  custom_hourly_rate_1: z.preprocess((val) => (val === "" ? null : Number(val)), z.number().min(0).nullable().optional()),
  custom_hourly_rate_2: z.preprocess((val) => (val === "" ? null : Number(val)), z.number().min(0).nullable().optional()),
  custom_hourly_rate_3: z.preprocess((val) => (val === "" ? null : Number(val)), z.number().min(0).nullable().optional()),
  logo_url: z.string().url().optional().nullable().or(z.literal("")),
  default_lesson_duration: z.enum(["60", "90", "120"]).optional().nullable(),
  instructor_pin: z.string().optional().nullable(),
  min_booking_notice_hours: z.preprocess(
    (val) => (val === "" ? 48 : Number(val)),
    z.number().min(0)
  ),
  require_booking_approval: z.boolean().default(false),
  booking_mode: z.enum(["gaps", "open"]).default("gaps"),
  booking_interval_mins: z.preprocess(
    (val) => (val === "" ? 30 : Number(val)),
    z.number().min(15).max(120)
  ),
  booking_buffer_mins: z.preprocess(
    (val) => (val === "" ? 15 : Number(val)),
    z.number().min(0).max(60)
  ),
  working_hours: z.record(z.object({
    active: z.boolean(),
    start: z.string(),
    end: z.string()
  }))
});

const ProfileSettingsForm: React.FC = () => {
  const { user } = useSession();
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [userRole, setUserRole] = useState<string | null>(null);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      first_name: "",
      last_name: "",
      hourly_rate: null,
      rate_1h: null,
      rate_1_5h: null,
      rate_2h: null,
      custom_hourly_rate_1: null,
      custom_hourly_rate_2: null,
      custom_hourly_rate_3: null,
      logo_url: "",
      default_lesson_duration: "60",
      instructor_pin: "",
      min_booking_notice_hours: 48,
      require_booking_approval: false,
      booking_mode: "gaps",
      booking_interval_mins: 30,
      booking_buffer_mins: 15,
      working_hours: {
        "1": { active: true, start: "09:00", end: "17:00" },
        "2": { active: true, start: "09:00", end: "17:00" },
        "3": { active: true, start: "09:00", end: "17:00" },
        "4": { active: true, start: "09:00", end: "17:00" },
        "5": { active: true, start: "09:00", end: "17:00" },
        "6": { active: false, start: "09:00", end: "17:00" },
        "0": { active: false, start: "09:00", end: "17:00" },
      }
    },
  });

  const fetchProfile = useCallback(async () => {
    if (!user) return;
    setIsLoadingProfile(true);
    
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

      if (error) throw error;

      if (data) {
        setUserRole(data.role);
        
        const rawHours = data.working_hours || {};
        const formattedHours: any = {};
        DAYS.forEach(day => {
          const config = rawHours[day.id] || { active: false, start: "09:00", end: "17:00" };
          formattedHours[day.id] = {
            active: config.active,
            start: typeof config.start === 'number' ? `${config.start.toString().padStart(2, '0')}:00` : config.start,
            end: typeof config.end === 'number' ? `${config.end.toString().padStart(2, '0')}:00` : config.end,
          };
        });

        form.reset({
          first_name: data.first_name || "",
          last_name: data.last_name || "",
          hourly_rate: data.hourly_rate,
          rate_1h: data.rate_1h,
          rate_1_5h: data.rate_1_5h,
          rate_2h: data.rate_2h,
          custom_hourly_rate_1: data.custom_hourly_rate_1,
          custom_hourly_rate_2: data.custom_hourly_rate_2,
          custom_hourly_rate_3: data.custom_hourly_rate_3,
          logo_url: data.logo_url || "",
          default_lesson_duration: (data.default_lesson_duration as "60" | "90" | "120") || "60",
          instructor_pin: data.instructor_pin || "",
          min_booking_notice_hours: data.min_booking_notice_hours ?? 48,
          require_booking_approval: data.require_booking_approval ?? false,
          booking_mode: data.booking_mode || "gaps",
          booking_interval_mins: data.booking_interval_mins ?? 30,
          booking_buffer_mins: data.booking_buffer_mins ?? 15,
          working_hours: formattedHours
        });
      }
    } catch (error: any) {
      console.error("Error fetching profile:", error);
    } finally {
      setIsLoadingProfile(false);
    }
  }, [user, form]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    if (!user) return;

    const { error } = await supabase
      .from("profiles")
      .update({
        first_name: values.first_name,
        last_name: values.last_name,
        hourly_rate: values.hourly_rate,
        rate_1h: values.rate_1h,
        rate_1_5h: values.rate_1_5h,
        rate_2h: values.rate_2h,
        custom_hourly_rate_1: values.custom_hourly_rate_1,
        custom_hourly_rate_2: values.custom_hourly_rate_2,
        custom_hourly_rate_3: values.custom_hourly_rate_3,
        logo_url: values.logo_url === "" ? null : values.logo_url,
        default_lesson_duration: values.default_lesson_duration,
        min_booking_notice_hours: values.min_booking_notice_hours,
        require_booking_approval: values.require_booking_approval,
        booking_mode: values.booking_mode,
        booking_interval_mins: values.booking_interval_mins,
        booking_buffer_mins: values.booking_buffer_mins,
        working_hours: values.working_hours,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);

    if (error) {
      showError("Failed to update profile: " + error.message);
    } else {
      showSuccess("Profile updated successfully!");
      fetchProfile();
    }
  };

  if (isLoadingProfile) {
    return <div className="space-y-4"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>;
  }

  const isStudent = userRole === 'student';
  const pinValue = form.watch("instructor_pin");
  const bookingMode = form.watch("booking_mode");

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <Avatar className="h-20 w-20 border-2 border-muted">
            <AvatarImage src={form.watch("logo_url") || undefined} className="object-contain" />
            <AvatarFallback><User className="h-10 w-10 text-muted-foreground" /></AvatarFallback>
          </Avatar>
          <FormField
            control={form.control}
            name="logo_url"
            render={({ field }) => (
              <FormItem className="flex-1 w-full">
                <FormLabel>Logo URL</FormLabel>
                <FormControl>
                  <Input placeholder="https://example.com/logo.png" {...field} value={field.value || ""} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {!isStudent && (
          <div className="p-4 border rounded-xl bg-primary/5 space-y-3">
            <h3 className="text-sm font-bold uppercase text-primary flex items-center gap-2">
              <Shield className="h-4 w-4" /> Instructor Access PIN
            </h3>
            <div className="space-y-1">
              <div className={cn(
                "p-3 rounded-lg font-mono text-xl sm:text-2xl tracking-[0.3em] sm:tracking-[0.5em] text-center border bg-background",
                !pinValue && "text-destructive border-destructive/20 bg-destructive/5"
              )}>
                {pinValue || "NOT ASSIGNED"}
              </div>
              <p className="text-[10px] text-muted-foreground mt-1 text-center">
                Give this PIN to your students so they can sign in.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="first_name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>First Name</FormLabel>
                <FormControl><Input {...field} value={field.value || ""} /></FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="last_name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Last Name</FormLabel>
                <FormControl><Input {...field} value={field.value || ""} /></FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="p-4 border rounded-xl bg-muted/30 space-y-4">
          <h3 className="text-sm font-bold uppercase text-muted-foreground flex items-center gap-2">
            <PoundSterling className="h-4 w-4" /> Lesson Rates
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="hourly_rate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Default Hourly Rate (£)</FormLabel>
                  <FormControl>
                    <Input type="number" step="0.01" {...field} value={field.value === null ? "" : field.value} onChange={(e) => field.onChange(e.target.value === "" ? null : parseFloat(e.target.value))} />
                  </FormControl>
                  <FormDescription className="text-[10px]">Used for students on the default price and as a fallback for durations.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="default_lesson_duration"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Default Duration</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value || "60"}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="60">1 hour</SelectItem>
                      <SelectItem value="90">1.5 hours</SelectItem>
                      <SelectItem value="120">2 hours</SelectItem>
                    </SelectContent>
                  </Select>
                </FormItem>
              )}
            />
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2">
            <FormField
              control={form.control}
              name="rate_1h"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-[10px] font-bold uppercase">1 Hour (£)</FormLabel>
                  <FormControl>
                    <Input type="number" step="0.01" placeholder="Auto" {...field} value={field.value === null ? "" : field.value} onChange={(e) => field.onChange(e.target.value === "" ? null : parseFloat(e.target.value))} />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="rate_1_5h"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-[10px] font-bold uppercase">1.5 Hour (£)</FormLabel>
                  <FormControl>
                    <Input type="number" step="0.01" placeholder="Auto" {...field} value={field.value === null ? "" : field.value} onChange={(e) => field.onChange(e.target.value === "" ? null : parseFloat(e.target.value))} />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="rate_2h"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-[10px] font-bold uppercase">2 Hour (£)</FormLabel>
                  <FormControl>
                    <Input type="number" step="0.01" placeholder="Auto" {...field} value={field.value === null ? "" : field.value} onChange={(e) => field.onChange(e.target.value === "" ? null : parseFloat(e.target.value))} />
                  </FormControl>
                </FormItem>
              )}
            />
          </div>

          <div className="space-y-3 border-t pt-4">
            <div>
              <h4 className="text-xs font-bold uppercase text-muted-foreground">Student-specific hourly rates</h4>
              <p className="text-[10px] text-muted-foreground">Assign these options from an individual student&apos;s profile.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField
                control={form.control}
                name="custom_hourly_rate_1"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[10px] font-bold uppercase">Custom 1 (£/hr)</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" placeholder="Optional" {...field} value={field.value === null ? "" : field.value} onChange={(e) => field.onChange(e.target.value === "" ? null : parseFloat(e.target.value))} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="custom_hourly_rate_2"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[10px] font-bold uppercase">Custom 2 (£/hr)</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" placeholder="Optional" {...field} value={field.value === null ? "" : field.value} onChange={(e) => field.onChange(e.target.value === "" ? null : parseFloat(e.target.value))} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="custom_hourly_rate_3"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[10px] font-bold uppercase">Custom 3 (£/hr)</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" placeholder="Optional" {...field} value={field.value === null ? "" : field.value} onChange={(e) => field.onChange(e.target.value === "" ? null : parseFloat(e.target.value))} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground italic">Leave duration rates blank to calculate from the default hourly rate.</p>
        </div>

        <div className="p-4 border rounded-xl bg-muted/30 space-y-6">
          <h3 className="text-sm font-bold uppercase text-muted-foreground flex items-center gap-2">
            <Clock className="h-4 w-4" /> Working Hours
          </h3>
          
          <div className="space-y-3">
            {DAYS.map((day) => (
              <div key={day.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-background rounded-lg border shadow-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <FormField
                    control={form.control}
                    name={`working_hours.${day.id}.active`}
                    render={({ field }) => (
                      <FormControl>
                        <Switch 
                          checked={field.value} 
                          onCheckedChange={field.onChange} 
                        />
                      </FormControl>
                    )}
                  />
                  <span className={cn("font-bold text-sm truncate", !form.watch(`working_hours.${day.id}.active`) && "text-muted-foreground")}>
                    {day.label}
                  </span>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2">
                  {form.watch(`working_hours.${day.id}.active`) ? (
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <FormField
                        control={form.control}
                        name={`working_hours.${day.id}.start`}
                        render={({ field }) => (
                          <Select onValueChange={(val) => field.onChange(val)} value={field.value}>
                            <FormControl><SelectTrigger className="w-[75px] sm:w-24 h-9 text-xs px-2"><SelectValue /></SelectTrigger></FormControl>
                            <SelectContent>
                              {TIME_OPTIONS.map((time) => (
                                <SelectItem key={time} value={time}>{time}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                      <span className="text-[10px] sm:text-xs font-bold text-muted-foreground">to</span>
                      <FormField
                        control={form.control}
                        name={`working_hours.${day.id}.end`}
                        render={({ field }) => (
                          <Select onValueChange={(val) => field.onChange(val)} value={field.value}>
                            <FormControl><SelectTrigger className="w-[75px] sm:w-24 h-9 text-xs px-2"><SelectValue /></SelectTrigger></FormControl>
                            <SelectContent>
                              {TIME_OPTIONS.map((time) => (
                                <SelectItem key={time} value={time}>{time}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                    </div>
                  ) : (
                    <span className="text-xs italic text-muted-foreground pr-2">Off Duty</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-4 border rounded-xl bg-muted/30 space-y-6">
          <h3 className="text-sm font-bold uppercase text-muted-foreground flex items-center gap-2">
            <CalendarRange className="h-4 w-4" /> Booking Preferences
          </h3>

          <FormField
            control={form.control}
            name="booking_mode"
            render={({ field }) => (
              <FormItem className="space-y-3">
                <FormLabel>Student Booking Mode</FormLabel>
                <FormControl>
                  <RadioGroup
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                  >
                    <FormItem>
                      <FormControl>
                        <RadioGroupItem value="gaps" className="sr-only" />
                      </FormControl>
                      <FormLabel className={cn(
                        "flex flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground cursor-pointer transition-all",
                        field.value === "gaps" && "border-primary bg-primary/5"
                      )}>
                        <Clock className="mb-3 h-6 w-6" />
                        <span className="font-bold text-sm">Specific Gaps Only</span>
                        <span className="text-[10px] text-muted-foreground text-center mt-1">Students only see slots you manually mark as "Available"</span>
                      </FormLabel>
                    </FormItem>
                    <FormItem>
                      <FormControl>
                        <RadioGroupItem value="open" className="sr-only" />
                      </FormControl>
                      <FormLabel className={cn(
                        "flex flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground cursor-pointer transition-all",
                        field.value === "open" && "border-primary bg-primary/5"
                      )}>
                        <CalendarRange className="mb-3 h-6 w-6" />
                        <span className="font-bold text-sm">Open Schedule</span>
                        <span className="text-[10px] text-muted-foreground text-center mt-1">Students can book any free time in your working day</span>
                      </FormLabel>
                    </FormItem>
                  </RadioGroup>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {bookingMode === "open" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-in fade-in slide-in-from-top-2 duration-200">
              <FormField
                control={form.control}
                name="booking_interval_mins"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-center gap-2">
                      <Timer className="h-3 w-3" /> Start Intervals
                    </FormLabel>
                    <Select onValueChange={field.onChange} value={field.value.toString()}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="15">Every 15 mins</SelectItem>
                        <SelectItem value="30">Every 30 mins</SelectItem>
                        <SelectItem value="60">Every hour</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormDescription className="text-[10px]">How often a lesson can start.</FormDescription>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="booking_buffer_mins"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-center gap-2">
                      <Clock className="h-3 w-3" /> Travel Buffer
                    </FormLabel>
                    <Select onValueChange={field.onChange} value={field.value.toString()}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="0">No gap</SelectItem>
                        <SelectItem value="15">15 mins</SelectItem>
                        <SelectItem value="30">30 mins</SelectItem>
                        <SelectItem value="45">45 mins</SelectItem>
                        <SelectItem value="60">1 hour</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormDescription className="text-[10px]">Gap to leave between lessons.</FormDescription>
                  </FormItem>
                )}
              />
            </div>
          )}

          <div className="space-y-4 pt-4 border-t">
            <FormField
              control={form.control}
              name="require_booking_approval"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border bg-background p-3 shadow-sm">
                  <div className="space-y-0.5 pr-4">
                    <FormLabel className="text-sm font-bold">Require Approval</FormLabel>
                    <p className="text-[10px] text-muted-foreground">You must manually confirm every student booking.</p>
                  </div>
                  <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="min_booking_notice_hours"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notice Period (Hours)</FormLabel>
                  <FormControl><Input type="number" {...field} onChange={(e) => field.onChange(parseInt(e.target.value))} /></FormControl>
                  <FormDescription className="text-[10px]">Students cannot book lessons starting sooner than this.</FormDescription>
                </FormItem>
              )}
            />
          </div>
        </div>

        <Button type="submit" className="w-full font-bold h-12 text-lg">Save Changes</Button>
      </form>
    </Form>
  );
};

export default ProfileSettingsForm;