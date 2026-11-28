"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, Clock3, ListChecks, Loader2, Plus, Trash2, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/auth/SessionContextProvider";
import { showError, showSuccess } from "@/utils/toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hasMatchingAvailableSlot, formatLessonLength } from "@/utils/waiting-list";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const LESSON_LENGTHS = [
  { value: 60, label: "1 hour" },
  { value: 90, label: "1.5 hours" },
  { value: 120, label: "2 hours" },
];

type ListType = "general" | "monthly";

type AvailabilitySlot = {
  day: string;
  start: string;
  end: string;
};

type AvailabilityOption = AvailabilitySlot & {
  enabled: boolean;
};

interface WaitingListEntry {
  id: string;
  student_id: string;
  list_type: ListType;
  start_month: string | null;
  availability: AvailabilitySlot[];
  lesson_length_minutes: number;
  notes: string | null;
  created_at: string;
  studentName: string;
}

type AvailableSlot = {
  start: string;
  end: string;
  status?: string;
  lessonType?: string;
};

const createAvailabilityOptions = (): AvailabilityOption[] =>
  DAYS.map((day) => ({ day, start: "09:00", end: "17:00", enabled: false }));

const formatAvailability = (availability: AvailabilitySlot[]) => {
  if (!availability.length) return "No days selected";
  return availability.map((slot) => `${slot.day.slice(0, 3)} ${slot.start}–${slot.end}`).join(" · ");
};

const WaitingList: React.FC = () => {
  const { user, isLoading: isSessionLoading } = useSession();
  const navigate = useNavigate();
  const [activeList, setActiveList] = useState<ListType>("general");
  const [entries, setEntries] = useState<WaitingListEntry[]>([]);
  const [students, setStudents] = useState<{ id: string; name: string }[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [availableSlots, setAvailableSlots] = useState<AvailableSlot[]>([]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [startMonth, setStartMonth] = useState("");
  const [lessonLengthMinutes, setLessonLengthMinutes] = useState(60);
  const [notes, setNotes] = useState("");
  const [availability, setAvailability] = useState<AvailabilityOption[]>(createAvailabilityOptions);

  const fetchWaitingList = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);

    try {
      const [studentsRes, entriesRes, availableSlotsRes] = await Promise.all([
        supabase
          .from("students")
          .select("id, name")
          .eq("user_id", user.id)
          .eq("is_past_student", false)
          .order("name", { ascending: true }),
        supabase
          .from("waiting_list_entries")
          .select("id, student_id, list_type, start_month, availability, lesson_length_minutes, notes, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("bookings")
          .select("start_time, end_time, status, lesson_type")
          .eq("user_id", user.id)
          .gte("start_time", new Date().toISOString())
          .order("start_time", { ascending: true }),
      ]);

      if (studentsRes.error) throw studentsRes.error;
      if (entriesRes.error) throw entriesRes.error;
      if (availableSlotsRes.error) throw availableSlotsRes.error;
      setAvailableSlots(
        (availableSlotsRes.data || []).map((slot) => ({
          start: slot.start_time,
          end: slot.end_time,
          status: slot.status,
          lessonType: slot.lesson_type,
        })),
      );

      const studentMap = new Map((studentsRes.data || []).map((student) => [student.id, student.name]));
      setStudents(studentsRes.data || []);
      setEntries(
        (entriesRes.data || []).map((entry: any) => ({
          ...entry,
          availability: Array.isArray(entry.availability) ? entry.availability : [],
          lesson_length_minutes: Number(entry.lesson_length_minutes) || 60,
          studentName: studentMap.get(entry.student_id) || "Unknown student",
        })),
      );
    } catch (error: any) {
      console.error("Error loading waiting list:", error);
      showError("Failed to load waiting list: " + error.message);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!isSessionLoading) fetchWaitingList();
  }, [fetchWaitingList, isSessionLoading]);

  const resetForm = (listType: ListType) => {
    setActiveList(listType);
    setSelectedStudentId("");
    setStartMonth("");
    setLessonLengthMinutes(60);
    setNotes("");
    setAvailability(createAvailabilityOptions());
  };

  const openAddDialog = (listType: ListType) => {
    resetForm(listType);
    setIsDialogOpen(true);
  };

  const updateAvailability = (index: number, changes: Partial<AvailabilityOption>) => {
    setAvailability((current) => current.map((slot, slotIndex) => slotIndex === index ? { ...slot, ...changes } : slot));
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;

    if (!selectedStudentId) {
      showError("Please select a student.");
      return;
    }

    if (activeList === "monthly" && !startMonth) {
      showError("Please choose the month the student wants to start.");
      return;
    }

    const selectedAvailability = availability
      .filter((slot) => slot.enabled)
      .map(({ day, start, end }) => ({ day, start, end }));

    if (!selectedAvailability.length) {
      showError("Please select at least one available day.");
      return;
    }

    setIsSaving(true);
    try {
      const { error } = await supabase.from("waiting_list_entries").insert({
        user_id: user.id,
        student_id: selectedStudentId,
        list_type: activeList,
        start_month: activeList === "monthly" ? `${startMonth}-01` : null,
        availability: selectedAvailability,
        lesson_length_minutes: lessonLengthMinutes,
        notes: notes.trim() || null,
      });

      if (error) throw error;
      showSuccess(`${activeList === "monthly" ? "Monthly" : "General"} waiting list entry added.`);
      setIsDialogOpen(false);
      await fetchWaitingList();
    } catch (error: any) {
      console.error("Error adding waiting list entry:", error);
      showError("Failed to add waiting list entry: " + error.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (entryId: string) => {
    setDeletingId(entryId);
    try {
      const { error } = await supabase
        .from("waiting_list_entries")
        .delete()
        .eq("id", entryId);
      if (error) throw error;
      setEntries((current) => current.filter((entry) => entry.id !== entryId));
      showSuccess("Waiting list entry removed.");
    } catch (error: any) {
      console.error("Error deleting waiting list entry:", error);
      showError("Failed to remove waiting list entry: " + error.message);
    } finally {
      setDeletingId(null);
    }
  };

  const entriesWithMatches = useMemo(
    () => entries.map((entry) => ({
      ...entry,
      hasMatchingSlot: hasMatchingAvailableSlot(
        entry.availability,
        availableSlots,
        entry.start_month,
        entry.lesson_length_minutes,
      ),
    })),
    [entries, availableSlots],
  );
  const generalEntries = useMemo(() => entriesWithMatches.filter((entry) => entry.list_type === "general"), [entriesWithMatches]);
  const monthlyEntries = useMemo(() => entriesWithMatches.filter((entry) => entry.list_type === "monthly"), [entriesWithMatches]);
  const visibleEntries = activeList === "general" ? generalEntries : monthlyEntries;

  if (isSessionLoading || isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight flex items-center gap-3">
            <ListChecks className="h-8 w-8 text-primary" />
            Waiting List
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Keep track of students waiting for suitable lesson times.</p>
        </div>
        <Button onClick={() => openAddDialog(activeList)} className="font-bold">
          <Plus className="mr-2 h-4 w-4" /> Add to {activeList === "monthly" ? "Monthly" : "General"} List
        </Button>
      </div>

      <Tabs value={activeList} onValueChange={(value) => setActiveList(value as ListType)}>
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="general">General Waiting List</TabsTrigger>
          <TabsTrigger value="monthly">Monthly Waiting List</TabsTrigger>
        </TabsList>

        <TabsContent value={activeList} className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                {activeList === "monthly" ? <CalendarDays className="h-5 w-5 text-primary" /> : <Users className="h-5 w-5 text-primary" />}
                {activeList === "monthly" ? "Monthly Waiting List" : "General Waiting List"}
              </CardTitle>
              <CardDescription>
                {activeList === "monthly"
                  ? "Students are grouped by the month they would like to start and their available times."
                  : "Students and the days and times they can attend lessons."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {visibleEntries.length === 0 ? (
                <div className="py-14 text-center text-muted-foreground">
                  <ListChecks className="h-12 w-12 mx-auto mb-4 opacity-20" />
                  <p>No students have been added to this waiting list yet.</p>
                  <Button variant="outline" className="mt-4" onClick={() => openAddDialog(activeList)}>
                    <Plus className="mr-2 h-4 w-4" /> Add Student
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className={`rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${entry.hasMatchingSlot ? "border-green-500 bg-green-50/80" : ""}`}
                    >
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-lg">{entry.studentName}</h3>
                          {entry.list_type === "monthly" && entry.start_month && (
                            <Badge variant="secondary" className="font-bold">
                              {new Date(`${entry.start_month}T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
                            </Badge>
                          )}
                          <Badge variant="outline">{formatLessonLength(entry.lesson_length_minutes)}</Badge>
                          {entry.hasMatchingSlot && (
                            <Badge className="bg-green-600 text-white hover:bg-green-600">
                              <Check className="mr-1 h-3 w-3" /> Matching slot available
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-start gap-2 text-sm text-muted-foreground">
                          <Clock3 className="h-4 w-4 mt-0.5 shrink-0" />
                          <span>{formatAvailability(entry.availability)}</span>
                        </div>
                        {entry.notes && <p className="text-sm text-muted-foreground">Note: {entry.notes}</p>}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive hover:bg-destructive/10 self-end lg:self-center"
                        onClick={() => handleDelete(entry.id)}
                        disabled={deletingId === entry.id}
                        aria-label={`Remove ${entry.studentName} from waiting list`}
                      >
                        {deletingId === entry.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add to {activeList === "monthly" ? "Monthly" : "General"} Waiting List</DialogTitle>
            <DialogDescription>
              Record the student&apos;s preferred days and lesson times.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-5">
            {students.length === 0 ? (
              <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                Add a student first before adding them to the waiting list.
                <Button type="button" variant="link" className="px-1" onClick={() => navigate("/students")}>
                  Go to Students
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="waiting-student">Student</Label>
                <Select value={selectedStudentId} onValueChange={setSelectedStudentId}>
                  <SelectTrigger id="waiting-student">
                    <SelectValue placeholder="Select a student" />
                  </SelectTrigger>
                  <SelectContent>
                    {students.map((student) => (
                      <SelectItem key={student.id} value={student.id}>{student.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {activeList === "monthly" && (
              <div className="space-y-2">
                <Label htmlFor="start-month">Month they want to start</Label>
                <Input id="start-month" type="month" value={startMonth} onChange={(event) => setStartMonth(event.target.value)} />
              </div>
            )}

            <div className="space-y-2">
              <Label>Lesson length they are looking for</Label>
              <Select value={String(lessonLengthMinutes)} onValueChange={(value) => setLessonLengthMinutes(Number(value))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LESSON_LENGTHS.map((length) => (
                    <SelectItem key={length.value} value={String(length.value)}>{length.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-3">
              <div>
                <Label>Days and times available</Label>
                <p className="text-xs text-muted-foreground mt-1">Select each day and set the time window the student can attend.</p>
              </div>
              <div className="space-y-2">
                {availability.map((slot, index) => (
                  <div key={slot.day} className="grid grid-cols-[auto_1fr_1fr] items-center gap-3 rounded-lg border p-3">
                    <Checkbox
                      checked={slot.enabled}
                      onCheckedChange={(checked) => updateAvailability(index, { enabled: checked === true })}
                      aria-label={`${slot.day} available`}
                    />
                    <Label className="font-medium">{slot.day}</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        type="time"
                        value={slot.start}
                        onChange={(event) => updateAvailability(index, { start: event.target.value })}
                        disabled={!slot.enabled}
                        aria-label={`${slot.day} start time`}
                      />
                      <span className="text-muted-foreground">to</span>
                      <Input
                        type="time"
                        value={slot.end}
                        onChange={(event) => updateAvailability(index, { end: event.target.value })}
                        disabled={!slot.enabled}
                        aria-label={`${slot.day} end time`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="waiting-notes">Notes (optional)</Label>
              <Textarea id="waiting-notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Any useful details about this student's request" />
            </div>

            <Button type="submit" className="w-full font-bold" disabled={isSaving || students.length === 0}>
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Add to Waiting List
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default WaitingList;
