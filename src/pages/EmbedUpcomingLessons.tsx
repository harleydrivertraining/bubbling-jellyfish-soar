"use client";

import React from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, isToday } from "date-fns";
import { Calendar, Clock, BookOpen, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface UpcomingLesson {
  id: string;
  start_time: string;
  end_time: string;
  lesson_type: string;
}

const EmbedUpcomingLessons = () => {
  const { identifier } = useParams<{ identifier: string }>();

  const { data: lessons = [], isLoading, isError } = useQuery({
    queryKey: ["public-upcoming-lessons-embed", identifier],
    queryFn: async () => {
      if (!identifier) return [];

      const { data, error } = await supabase.rpc("get_public_upcoming_lessons", {
        instructor_identifier: identifier,
      });

      if (error) throw error;
      return (data || []) as UpcomingLesson[];
    },
    enabled: !!identifier,
  });

  if (isLoading) {
    return (
      <div className="flex min-h-[180px] items-center justify-center bg-background p-6">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading upcoming lessons" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="bg-background p-6 text-center font-sans text-sm text-muted-foreground">
        Unable to load upcoming lessons.
      </div>
    );
  }

  return (
    <div className="min-h-[180px] bg-background p-3 font-sans sm:p-5">
      <Card className="overflow-hidden border-none shadow-md">
        <CardHeader className="bg-primary p-4 text-primary-foreground">
          <CardTitle className="text-xl font-bold">Upcoming Lessons</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {lessons.length === 0 ? (
            <div className="p-12 text-center">
              <Calendar className="mx-auto mb-4 h-16 w-16 text-muted-foreground/20" />
              <p className="font-medium text-muted-foreground">No upcoming lessons.</p>
            </div>
          ) : (
            <div className="divide-y divide-muted">
              {lessons.map((lesson) => {
                const startTime = new Date(lesson.start_time);
                const lessonIsToday = isToday(startTime);

                return (
                  <div
                    key={lesson.id}
                    className={cn(
                      "flex items-start gap-4 p-5 transition-colors hover:bg-muted/30",
                      lessonIsToday && "border-l-4 border-l-primary bg-primary/5",
                    )}
                  >
                    <div className="flex min-w-[64px] flex-col items-center justify-center rounded-xl border bg-muted py-2 shadow-sm">
                      <span className="text-[10px] font-black uppercase tracking-tighter text-muted-foreground">
                        {format(startTime, "MMM")}
                      </span>
                      <span className="text-2xl font-black leading-none">{format(startTime, "dd")}</span>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="truncate text-lg font-bold text-foreground">
                          {lesson.lesson_type === "Personal" ? "Personal Time" : lesson.lesson_type || "Driving Lesson"}
                        </h4>
                        {lessonIsToday && (
                          <Badge variant="default" className="h-5 shrink-0 bg-blue-600 px-2 text-[10px] font-bold">
                            TODAY
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center text-sm text-muted-foreground">
                        <Clock className="mr-2 h-4 w-4 shrink-0 text-primary/60" />
                        <span className="font-medium">
                          {format(startTime, "p")} - {format(new Date(lesson.end_time), "p")}
                        </span>
                      </div>
                      <div className="flex items-center text-sm text-muted-foreground">
                        <BookOpen className="mr-2 h-4 w-4 shrink-0 text-primary/60" />
                        <span className="font-medium">{lesson.lesson_type || "Driving Lesson"}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default EmbedUpcomingLessons;
